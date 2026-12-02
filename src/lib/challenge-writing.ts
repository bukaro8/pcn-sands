import type { ChallengeGeneration } from "@/lib/challenge-generation";
import type { DeliveryEvidenceAnalysis } from "@/lib/delivery-evidence";

export type ChallengeWritingInput = {
  stage: string;
  reason: string;
  evidenceOption: string;
  additionalCircumstances: string;
  pcn: {
    reference: string;
    vehicleRegistration: string;
    issuerName: string;
    issuerType: string;
    contraventionCode: string | null;
    contraventionLocation: string;
    contraventionDate: string;
    contraventionTime: string | null;
    issueDate: string;
    noticeType: string;
    caseNotes: string | null;
  };
  invoice: {
    reference: string | null;
    invoiceDate: string | null;
    deliveryDate: string | null;
    deliveryAddress: string | null;
    billingAddress: string | null;
    recipient: string | null;
    supplier: string | null;
    description: string | null;
    deliveryTime: string | null;
    deliveryTimeEnd: string | null;
    deliveryTimeKind: string | null;
    otherFacts: string | null;
  } | null;
  evidenceAnalysis: DeliveryEvidenceAnalysis;
};

const reasonLabels: Record<string, string> = {
  LOADING_UNLOADING: "loading or unloading connected with a delivery",
  PARKING_RESTRICTION_SIGNAGE: "the parking restriction or signage",
  OTHER_CIRCUMSTANCES: "the administrator's recorded circumstances",
};

export function buildChallengeWritingPrompt(input: ChallengeWritingInput): string {
  const issuerGuidance = input.pcn.issuerType === "PRIVATE"
    ? "Use private parking notice terminology."
    : "Use terminology appropriate to the issuer and known challenge stage.";
  const evidenceGuidance = input.invoice
    ? "For loading or unloading, use the reviewed delivery docket or invoice as the primary evidence. Include its verified reference, commercial goods, recipient, address, date and stated time window where relevant. Do not describe an invoice alone as conclusive proof of loading or an exemption."
    : "No reviewed invoice is available. Do not imply that an invoice or delivery document exists.";
  const additionalCircumstances = input.additionalCircumstances.trim()
    ? `Administrator-supplied additional circumstances (use only this explicitly provided wording as supporting context, without presenting it as driver testimony): ${input.additionalCircumstances.trim()}.`
    : "";

  return `Act as an experienced UK parking appeals specialist representing a commercial catering delivery company. Write a concise, confident and persuasive challenge in natural British English (aim for 120–170 words) seeking cancellation of the PCN.

Defend the case using the strongest verified facts. Identify PCN ${input.pcn.reference} and vehicle ${input.pcn.vehicleRegistration}. The selected reason is ${reasonLabels[input.reason] ?? input.reason}. ${evidenceGuidance} Mention relevant photographs only when they positively support the case. ${issuerGuidance}

Do not investigate weaknesses in the letter: leave missing facts, contradictions and uncertainty in missingInformation for private review. Omit unsupported claims rather than mentioning doubts, speculative delays or gaps. Do not question signage, restrictions or enforcement unless specific evidence supports an argument that materially strengthens this case. Never invent delivery activity, driver statements, legal exemptions, proximity, dates, times or evidence. Treat a scheduled delivery window as a schedule, not a confirmed delivery time; an invoice date is not necessarily a delivery date. Different streets do not by themselves disprove a delivery; a matching postcode district is only a clue, not verified proximity. Do not conceal material contradictions or claim an exemption is established without evidence.

Write only the finished letter in challengeText, without internal labels or evidence-review notes. End with a clear request to cancel the PCN.

Challenge stage: ${input.stage}.
Evidence selection: ${input.evidenceOption}.
${additionalCircumstances}
Saved PCN facts: ${JSON.stringify(input.pcn)}.
Reviewed invoice facts: ${JSON.stringify(input.invoice)}.
Private evidence analysis (never quote its labels or concerns in challengeText): ${JSON.stringify(input.evidenceAnalysis)}.

Return the existing structured challenge: challengeText is the finished appeal only; evidence echoes reviewed facts actually used; missingInformation contains concise private confirmation requests and contradictions.`;
}

export function buildChatGptChallengePrompt(input: {
  stage: string;
  reason: string;
  additionalCircumstances: string;
  facts: Record<string, unknown>;
}): string {
  const additionalCircumstances = input.additionalCircumstances.trim()
    ? `Explicit administrator-supplied additional circumstances (use as supporting context only, never as invented driver testimony): ${input.additionalCircumstances.trim()}`
    : "";
  return `Act as an experienced UK parking appeals specialist representing a commercial catering delivery company. Write a concise, confident and persuasive British English challenge (aim for 120–170 words) seeking cancellation of the PCN. Use only the reviewed facts below${additionalCircumstances ? " and the explicitly supplied additional circumstances" : ""}.

Defend the case using the strongest verified evidence. Identify the PCN and vehicle accurately. For loading or unloading, prioritise the delivery docket or invoice, commercial goods, recipient, address, date and stated time window where relevant. Mention photographs only if they positively support the challenge. Do not discuss weaknesses, missing evidence, speculative delays or unnecessary doubts in the letter. Do not question signage, restrictions or enforcement without specific supporting evidence that materially strengthens the case. Never invent delivery activity, driver statements, legal exemptions, proximity, dates, times or documents. A scheduled window is not a confirmed delivery time; an invoice date is not necessarily a delivery date. Different streets do not alone disprove a delivery, and matching postcode districts do not prove proximity. Do not conceal material contradictions or claim an exemption is established without evidence. Use natural prose without internal labels or evidence-review notes. End with a clear request to cancel the PCN.

Return only the finished editable challenge letter, with no commentary before or after it.

Stage: ${input.stage}
Selected reason: ${reasonLabels[input.reason] ?? input.reason}
${additionalCircumstances}
Reviewed case, invoice and private evidence analysis: ${JSON.stringify(input.facts)}`;
}

function normalized(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function compact(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function includesDate(text: string, isoDate: string) {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const [, year, month, day] = match;
  const monthName = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(month) - 1];
  return [isoDate, `${Number(day)} ${monthName} ${year}`, `${day} ${monthName} ${year}`].some((value) => text.toLowerCase().includes(value.toLowerCase()));
}

export type ChallengeQualityIssueCode =
  | "draft_too_brief"
  | "draft_too_long"
  | "pcn_reference_missing"
  | "vehicle_registration_missing"
  | "internal_label_present"
  | "private_weakness_exposed"
  | "driver_testimony_invented"
  | "unsupported_legal_claim"
  | "proximity_overstated"
  | "postcode_warning_contradicted"
  | "time_comparison_contradicted"
  | "scheduled_window_overstated"
  | "invoice_evidence_not_used"
  | "invoice_reference_mismatch"
  | "delivery_address_mismatch"
  | "delivery_date_mismatch";

export type ChallengeQualityIssue = {
  code: ChallengeQualityIssueCode;
  message: string;
};

export type ChallengeQualityAdvisoryCode =
  | "invoice_reference_omitted"
  | "delivery_address_omitted"
  | "recipient_omitted"
  | "evidence_date_omitted"
  | "delivery_window_start_omitted"
  | "delivery_window_end_omitted";

export function challengeQualityReport(generation: ChallengeGeneration, input: ChallengeWritingInput): {
  blockingIssues: ChallengeQualityIssue[];
  advisoryCodes: ChallengeQualityAdvisoryCode[];
} {
  const issues: ChallengeQualityIssue[] = [];
  const advisories: ChallengeQualityAdvisoryCode[] = [];
  const add = (code: ChallengeQualityIssueCode, message: string) => issues.push({ code, message });
  const text = generation.challengeText;
  const lower = text.toLowerCase();
  if (text.length < 180) add("draft_too_brief", "The draft is too brief to explain the case professionally.");
  if (text.length > 6000) add("draft_too_long", "The draft is unnecessarily long.");
  if (!lower.includes(input.pcn.reference.toLowerCase())) add("pcn_reference_missing", "The saved PCN reference is missing.");
  if (!compact(text).includes(compact(input.pcn.vehicleRegistration))) add("vehicle_registration_missing", "The saved vehicle registration is missing.");
  if (/^(?:grounds?|evidence review|analysis|missing information)\s*:/im.test(text) || /\b(?:LOADING_UNLOADING|PARKING_RESTRICTION_SIGNAGE|OTHER_CIRCUMSTANCES)\b/.test(text)) add("internal_label_present", "The draft contains an internal or mechanical label.");
  if (/insufficient to (?:demonstrate|prove)|does not prove|cannot establish|evidence is weak|lack of evidence/i.test(text)) add("private_weakness_exposed", "The draft exposes private evidence weaknesses.");
  if (/\bthe driver (?:confirms?|states?|advises?|reports?|says|explains?)\b/i.test(text)) add("driver_testimony_invented", "The draft relies on driver testimony.");
  const legalClaim = text.match(/\b(?:Traffic Management Act|Road Traffic Regulation Act|Protection of Freedoms Act|statutory exemption|regulation \d+)/i)?.[0];
  if (legalClaim && !JSON.stringify(input).toLowerCase().includes(legalClaim.toLowerCase())) add("unsupported_legal_claim", "The draft introduces an unsupported legal claim.");
  if (input.evidenceAnalysis.location.status !== "VERIFIED_NEARBY" && /\b(?:nearby|adjacent|a short distance|in close proximity|immediate vicinity)\b/i.test(text) && !/\b(?:nearby|adjacent|a short distance|in close proximity|immediate vicinity)\b/i.test(input.additionalCircumstances)) add("proximity_overstated", "The draft overstates geographical proximity.");
  if (input.evidenceAnalysis.location.status === "UNVERIFIED" && /\b(?:same|share|both)\b.{0,60}\bpostcode(?: district)?\b/i.test(text)) add("postcode_warning_contradicted", "The draft contradicts the private postcode warning.");
  if (input.evidenceAnalysis.time.status === "OUTSIDE_STATED_WINDOW" && /\b(?:within|during|consistent with)\b.{0,50}\b(?:window|delivery time)\b/i.test(text)) add("time_comparison_contradicted", "The draft contradicts the recorded time comparison.");
  if (input.invoice?.deliveryTimeKind === "SCHEDULED_WINDOW" && /\b(?:delivery (?:occurred|took place|was completed)|confirmed delivery)\b/i.test(text) && !/deliver(?:y|ed).{0,80}(?:confirm|occurred|completed)/i.test(input.additionalCircumstances)) add("scheduled_window_overstated", "The draft treats a scheduled window as confirmed delivery.");
  const invoiceEvidenceDate = input.invoice?.deliveryDate ?? input.invoice?.invoiceDate;
  const evidenceMentions = [
    input.invoice?.reference && compact(text).includes(compact(input.invoice.reference)),
    input.invoice?.deliveryAddress && compact(text).includes(compact(input.invoice.deliveryAddress)),
    input.invoice?.recipient && compact(text).includes(compact(input.invoice.recipient)),
    invoiceEvidenceDate && includesDate(text, invoiceEvidenceDate),
    input.invoice?.deliveryTime && text.includes(input.invoice.deliveryTime),
    input.invoice?.deliveryTimeEnd && text.includes(input.invoice.deliveryTimeEnd),
  ].filter((value): value is boolean => typeof value === "boolean");
  if (input.reason === "LOADING_UNLOADING" && input.evidenceOption === "DELIVERY_INVOICE" && input.invoice && evidenceMentions.length > 0 && !evidenceMentions.some(Boolean)) {
    add("invoice_evidence_not_used", "The draft does not use any reviewed invoice fact.");
  }
  if (input.evidenceOption === "DELIVERY_INVOICE" && input.invoice?.reference && !compact(text).includes(compact(input.invoice.reference))) advisories.push("invoice_reference_omitted");
  if (input.reason === "LOADING_UNLOADING" && input.invoice?.deliveryAddress && !compact(text).includes(compact(input.invoice.deliveryAddress))) advisories.push("delivery_address_omitted");
  if (input.reason === "LOADING_UNLOADING" && input.invoice?.recipient && !compact(text).includes(compact(input.invoice.recipient))) advisories.push("recipient_omitted");
  if (input.reason === "LOADING_UNLOADING" && invoiceEvidenceDate && !includesDate(text, invoiceEvidenceDate)) advisories.push("evidence_date_omitted");
  if (input.reason === "LOADING_UNLOADING" && input.invoice?.deliveryTime && !text.includes(input.invoice.deliveryTime)) advisories.push("delivery_window_start_omitted");
  if (input.reason === "LOADING_UNLOADING" && input.invoice?.deliveryTimeEnd && !text.includes(input.invoice.deliveryTimeEnd)) advisories.push("delivery_window_end_omitted");
  if (generation.evidence.reference && input.invoice?.reference && normalized(generation.evidence.reference) !== normalized(input.invoice.reference)) add("invoice_reference_mismatch", "The generated invoice reference does not match the reviewed evidence.");
  if (generation.evidence.deliveryAddress && input.invoice?.deliveryAddress && normalized(generation.evidence.deliveryAddress) !== normalized(input.invoice.deliveryAddress)) add("delivery_address_mismatch", "The generated delivery address does not match the reviewed evidence.");
  if (generation.evidence.deliveryDate && input.invoice?.deliveryDate && generation.evidence.deliveryDate !== input.invoice.deliveryDate) add("delivery_date_mismatch", "The generated delivery date does not match the reviewed evidence.");
  return {
    blockingIssues: [...new Map(issues.map((issue) => [issue.code, issue])).values()],
    advisoryCodes: [...new Set(advisories)],
  };
}

export function challengeQualityIssues(generation: ChallengeGeneration, input: ChallengeWritingInput): string[] {
  return challengeQualityReport(generation, input).blockingIssues.map((issue) => issue.message);
}
