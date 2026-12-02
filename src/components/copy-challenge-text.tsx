"use client";

import { useState } from "react";

export function CopyChallengeText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <button className="min-h-11 rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-semibold text-[var(--ink)]" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } }} type="button">{copied ? "Copied" : "Copy challenge"}</button>;
}
