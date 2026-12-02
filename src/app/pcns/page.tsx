import Link from "next/link";
import { FileSearch, Plus } from "lucide-react";

import type { ChallengeStatus, PaymentStatus, Prisma } from "@/generated/prisma/client";
import { StatusBadge } from "@/components/status-badge";
import { DatabaseFailure } from "@/components/database-failure";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { challengeStatuses, isOverdue, paymentStatuses, statusLabel } from "@/lib/pcn";
import { normalizeUkRegistration } from "@/lib/vehicles";

export const dynamic = "force-dynamic";

export default async function PcnListPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const search = params.search?.trim() ?? "";
  const tabs = [{ key: "AWAITING_CHALLENGE", label: "Preparing" }, { key: "AWAITING_DECISION", label: "Awaiting" }, { key: "ACCEPTED", label: "Accepted" }, { key: "REJECTED", label: "Rejected" }] as const;
  const activeTab = challengeStatuses.includes(params.tab as ChallengeStatus) ? params.tab as ChallengeStatus : "AWAITING_CHALLENGE";
  const where: Prisma.PcnWhereInput = {};
  if (search) where.OR = [{ reference: { contains: search, mode: "insensitive" } }, { vehicle: { registrationNormalized: { contains: normalizeUkRegistration(search) } } }, { issuer: { name: { contains: search, mode: "insensitive" } } }];
  where.challengeStatus = activeTab;
  if (paymentStatuses.includes(params.paymentStatus as (typeof paymentStatuses)[number])) where.paymentStatus = params.paymentStatus as PaymentStatus;
  if (params.issuerId) where.issuerId = params.issuerId;
  if (params.vehicleId) where.vehicleId = params.vehicleId;

  let result;
  try {
    const { prisma } = await import("@/lib/prisma");
    result = await Promise.all([
    prisma.pcn.findMany({ where, include: { vehicle: true, issuer: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.pcn.groupBy({ by: ["challengeStatus"], _count: { _all: true } }),
    prisma.issuer.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.vehicle.findMany({ select: { id: true, registrationDisplay: true }, orderBy: { registrationNormalized: "asc" } }),
    ]);
  } catch (error) {
    return <DatabaseFailure error={error} operation="PCN list load" retryPath="/pcns" />;
  }
  const [pcns, counts, issuers, vehicles] = result;
  const tabHref = (tab: string) => `/pcns?${new URLSearchParams({ ...(search ? { search } : {}), ...(params.paymentStatus ? { paymentStatus: params.paymentStatus } : {}), ...(params.issuerId ? { issuerId: params.issuerId } : {}), ...(params.vehicleId ? { vehicleId: params.vehicleId } : {}), tab }).toString()}`;

  return <main className="min-h-screen bg-slate-50"><header className="border-b bg-white"><div className="flex flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8"><div><p className="warm-eyebrow">Case library</p><h1 className="mt-1 text-3xl font-semibold">PCNs</h1><p className="mt-1 text-sm text-slate-600">Newest cases first, by the date added.</p></div><Link className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--surface)]" href="/pcns/new"><Plus className="size-4" />Add PCN</Link></div></header><div className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">{params.message && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{params.message}</p>}<nav aria-label="PCN status" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{tabs.map((tab) => <Link aria-current={activeTab === tab.key ? "page" : undefined} className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${activeTab === tab.key ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--ink)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]"}`} href={tabHref(tab.key)} key={tab.key}><span>{tab.label}</span><span className="rounded-full bg-[var(--surface-raised)] px-2 py-0.5">{counts.find((count) => count.challengeStatus === tab.key)?._count._all ?? 0}</span></Link>)}</nav><Card><CardHeader><CardTitle>Find a case</CardTitle></CardHeader><CardContent><form className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"><input name="tab" type="hidden" value={activeTab} /><label className="text-sm font-medium">Search<input className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" defaultValue={search} name="search" placeholder="Reference, vehicle or issuer" /></label><label className="text-sm font-medium">Payment<select className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" defaultValue={params.paymentStatus ?? ""} name="paymentStatus"><option value="">All</option>{paymentStatuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label><label className="text-sm font-medium">Issuer<select className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" defaultValue={params.issuerId ?? ""} name="issuerId"><option value="">All</option>{issuers.map((issuer) => <option key={issuer.id} value={issuer.id}>{issuer.name}</option>)}</select></label><label className="text-sm font-medium">Vehicle<select className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" defaultValue={params.vehicleId ?? ""} name="vehicleId"><option value="">All</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.registrationDisplay}</option>)}</select></label><div className="flex items-end gap-3"><button className="min-h-11 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--surface)]" type="submit">Apply filters</button><Link className="px-2 py-2 text-sm font-medium underline" href="/pcns">Clear</Link></div></form></CardContent></Card><Card><CardHeader><CardTitle>{pcns.length} {tabs.find((tab) => tab.key === activeTab)?.label.toLowerCase()} PCN{pcns.length === 1 ? "" : "s"}</CardTitle></CardHeader><CardContent>{pcns.length ? <div className="grid gap-3">{pcns.map((pcn) => <Link className="block rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] p-4 transition-colors hover:bg-[var(--primary-soft)]" href={`/pcns/${pcn.id}`} key={pcn.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><strong className="text-xl tracking-wide text-[var(--ink)]">{pcn.vehicle.registrationDisplay}</strong><p className="mt-1 text-sm text-[var(--muted)]">{pcn.reference} · {pcn.issuer.name}</p><p className="mt-2 text-xs text-[var(--muted)]">Added {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(pcn.createdAt)} · {pcn.paymentDeadline ? `Payment deadline ${new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(pcn.paymentDeadline)}` : "No payment deadline recorded"}</p></div><div className="flex flex-wrap gap-2"><StatusBadge status={pcn.challengeStatus} />{isOverdue(pcn.paymentStatus, pcn.paymentDeadline) && <StatusBadge status={pcn.paymentStatus} />}</div></div></Link>)}</div> : <div className="empty-state"><FileSearch className="size-8" /><strong>No cases found</strong><span>Try clearing a filter or add a new PCN.</span></div>}</CardContent></Card></div></main>;
}
