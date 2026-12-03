import "dotenv/config";
import { writeFile } from "node:fs/promises";

import { buildReportPdf } from "../src/lib/report-pdf";
import { createReportSnapshot, reportForPdf } from "../src/lib/reporting";
import { prisma } from "../src/lib/prisma";
import { getOrCreateVehicle } from "../src/lib/vehicles";

async function main() {
  const suffix = `report-${Date.now()}`;
  const issuer = await prisma.issuer.create({ data: { name: `Report Council ${suffix}`, normalizedName: `report council ${suffix}`, type: "COUNCIL" } });
  const vehicle = await getOrCreateVehicle(`R${Date.now()}`);
  const reportIds: string[] = [];
  const pcnIds: string[] = [];
  try {
    const pcn = await prisma.pcn.create({ data: { reference: `REPORT-${suffix}`, vehicleId: vehicle.id, issuerId: issuer.id, contraventionLocation: "Report Street", contraventionDate: new Date("2040-01-02T00:00:00.000Z"), issueDate: new Date("2040-01-03T00:00:00.000Z"), noticeType: "ORIGINAL_PCN", challengeStatus: "AWAITING_DECISION", paymentStatus: "PAYMENT_REQUIRED", paymentDeadline: new Date("2040-01-20T00:00:00.000Z"), paymentAmountPence: 6500 } });
    const pcnId = pcn.id;
    pcnIds.push(pcnId);
    for (const [label, status, outcome, decisionDate] of [
      ["OLD-ACCEPTED-1", "ACCEPTED", "ACCEPTED", "2039-12-01T12:00:00.000Z"],
      ["OLD-ACCEPTED-2", "ACCEPTED", "ACCEPTED", "2039-12-02T12:00:00.000Z"],
      ["REJECTED", "REJECTED", "REJECTED", "2040-01-06T00:00:00.000Z"],
      ["PREPARING", "AWAITING_CHALLENGE", null, null],
      ["OLD-AWAITING", "AWAITING_DECISION", "PENDING", null],
    ] as const) {
      const item = await prisma.pcn.create({ data: { reference: `REPORT-${suffix}-${label}`, vehicleId: vehicle.id, issuerId: issuer.id, contraventionLocation: "Fictional Road", contraventionDate: new Date("2039-11-01T00:00:00.000Z"), issueDate: new Date("2039-11-02T00:00:00.000Z"), noticeType: "ORIGINAL_PCN", challengeStatus: status, paymentStatus: "NOT_REQUIRED" } });
      pcnIds.push(item.id);
      if (outcome) await prisma.challenge.create({ data: { pcnId: item.id, stage: "INITIAL", submissionDate: new Date("2039-11-03T12:00:00.000Z"), outcome, decisionDate: decisionDate ? new Date(decisionDate) : null } });
    }
    const nextStatusCheckDate = new Date("2040-01-18T00:00:00.000Z");
    await prisma.challenge.create({ data: { pcnId, stage: "INITIAL", submissionDate: new Date("2040-01-04T00:00:00.000Z"), outcome: "PENDING", nextStatusCheckDate } });
    await prisma.challenge.create({ data: { pcnId, stage: "FORMAL", submissionDate: new Date("2040-01-05T00:00:00.000Z"), outcome: "ACCEPTED", decisionDate: new Date("2040-01-05T00:00:00.000Z") } });
    const weekOne = await createReportSnapshot("WEEKLY", new Date("2040-01-06T09:00:00.000Z")); reportIds.push(weekOne.id);
    await prisma.pcn.update({ where: { id: pcnId }, data: { paymentAmountPence: 8200, paymentDeadline: new Date("2040-01-25T00:00:00.000Z") } });
    const weekOneAgain = await createReportSnapshot("WEEKLY", new Date("2040-01-06T12:00:00.000Z")); reportIds.push(weekOneAgain.id);
    if (weekOne.id === weekOneAgain.id) throw new Error("Repeated weekly generation reused an older report");
    const entryOne = weekOne.entries.find((entry) => entry.pcnId === pcnId);
    if (entryOne?.paymentNoticeNumber !== 1) throw new Error("First payment notice was not recorded");
    if (entryOne.nextStatusCheckDate?.toISOString() !== nextStatusCheckDate.toISOString()) throw new Error("Next status check was not preserved in the report snapshot");
    const entryOneAgain = weekOneAgain.entries.find((entry) => entry.pcnId === pcnId);
    if (entryOneAgain?.paymentAmountPence !== 8200 || entryOneAgain.paymentNoticeNumber !== 1) throw new Error("Repeated generation did not use current data or changed the same-period notice number");
    const summary = await reportForPdf(weekOne.id);
    if (!summary || summary.submitted !== 1 || summary.accepted !== 1 || summary.rejected !== 0 || summary.report.entries.find((entry) => entry.pcnId === pcnId)?.paymentAmountPence !== 6500) throw new Error("Executive report period activity or payment amount was incorrect");
    const testEntries = summary.report.entries.filter((entry) => pcnIds.includes(entry.pcnId));
    if (testEntries.length !== 6 || testEntries.filter((entry) => entry.challengeStatus === "ACCEPTED").length !== 2 || testEntries.filter((entry) => entry.challengeStatus === "REJECTED").length !== 1 || testEntries.filter((entry) => entry.challengeStatus === "AWAITING_DECISION").length !== 2 || testEntries.filter((entry) => entry.challengeStatus === "AWAITING_CHALLENGE").length !== 1) throw new Error("Older cases were missing from the weekly register");
    if (Object.values(summary.outcomeCounts).reduce((sum, count) => sum + count, 0) !== summary.outcomeTotal || summary.outcomeTotal !== summary.report.entries.length) throw new Error("Weekly summary and register do not reconcile");
    const monthlySameWindow = await createReportSnapshot("MONTHLY", new Date("2040-01-06T09:00:00.000Z")); reportIds.push(monthlySameWindow.id);
    if (monthlySameWindow.type !== "MONTHLY" || monthlySameWindow.id === weekOneAgain.id) throw new Error("Weekly and monthly report histories were not independent");
    const monthlySummary = await reportForPdf(monthlySameWindow.id);
    if (!monthlySummary || monthlySummary.report.entries.filter((entry) => pcnIds.includes(entry.pcnId)).length !== 6 || monthlySummary.outcomeCounts.accepted < 2 || Object.values(monthlySummary.outcomeCounts).reduce((sum, count) => sum + count, 0) !== monthlySummary.outcomeTotal) throw new Error("Monthly overall counts and register do not reconcile");
    if (monthlySummary.rejected !== 1 || monthlySummary.accepted !== 1 || monthlySummary.submitted !== 1) throw new Error("Monthly period activity was incorrect");
    const weekTwo = await createReportSnapshot("WEEKLY", new Date("2040-01-13T09:00:00.000Z")); reportIds.push(weekTwo.id);
    const entryTwo = weekTwo.entries.find((entry) => entry.pcnId === pcnId);
    if (entryTwo?.paymentNoticeNumber !== 2) throw new Error("Outstanding payment did not carry over as a second notice");
    const monthly = await createReportSnapshot("MONTHLY", new Date("2040-02-05T09:00:00.000Z")); reportIds.push(monthly.id);
    const pdf = await buildReportPdf(weekTwo.id);
    if (!pdf || !new TextDecoder().decode(pdf.slice(0, 8)).startsWith("%PDF-1.")) throw new Error("PDF generation failed");
    await writeFile("/private/tmp/pcn-report-verification.pdf", pdf);
    console.log(`Versioned report generation, current-data snapshots, weekly/monthly independence and PDF generation successful; monthly report ${monthly.id} created`);
  } finally {
    if (reportIds.length) await prisma.reportHistory.deleteMany({ where: { id: { in: reportIds } } });
    if (pcnIds.length) await prisma.pcn.deleteMany({ where: { id: { in: pcnIds } } });
    await prisma.vehicle.delete({ where: { id: vehicle.id } });
    await prisma.issuer.delete({ where: { id: issuer.id } });
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
