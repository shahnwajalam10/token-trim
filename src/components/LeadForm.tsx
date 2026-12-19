"use client";

import { useState } from "react";
import { SPEND_BANDS } from "@/lib/schema";

type Kind = "consult" | "price-alert";

export function LeadForm({
  kind,
  reportSlug,
  getSlug,
}: {
  kind: Kind;
  reportSlug?: string;
  /** Lazily saves the report so the email can link to it. */
  getSlug?: () => Promise<string | undefined>;
}) {
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setStatus("sending");
    const slug = reportSlug ?? (await getSlug?.().catch(() => undefined));
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: fd.get("email"),
        company: fd.get("company") ?? "",
        role: fd.get("role") ?? "",
        spendBand: fd.get("spendBand") ?? "",
        website: fd.get("website") ?? "",
        kind,
        reportSlug: slug,
      }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.ok) {
      setStatus("done");
      setMessage(
        kind === "price-alert"
          ? "You're on the list. We'll only email when prices move in your favour."
          : "Thanks! Check your inbox for a copy of the report. A Meterline engineer will be in touch.",
      );
    } else {
      setStatus("error");
      setMessage(json?.message ?? "Something went wrong. Please try again.");
    }
  }

  if (status === "done") {
    return <p role="status" className="rounded-md bg-surface p-4 text-good">{message}</p>;
  }

  const title = kind === "price-alert" ? "Get a price-drop alert" : "Email me this report";
  const input = "mt-1 w-full rounded-md border border-line bg-surface px-3 py-2";
  return (
    <form id="lead" onSubmit={onSubmit} className="rounded-lg border border-line bg-surface p-5" aria-labelledby="lead-h">
      <h2 id="lead-h" className="font-semibold">{title}</h2>
      <p className="text-sm text-ink-2">
        {kind === "price-alert"
          ? "One email when a price change makes your workload cheaper. Nothing else."
          : "We'll send you the link, and a Meterline engineer can walk you through it. Company and role are optional."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          Work email
          <input name="email" type="email" required autoComplete="email" maxLength={200} className={input} />
        </label>
        {kind === "consult" && (
          <>
            <label className="text-sm">
              Company <span className="text-ink-2">(optional)</span>
              <input name="company" autoComplete="organization" maxLength={120} className={input} />
            </label>
            <label className="text-sm">
              Role <span className="text-ink-2">(optional)</span>
              <input name="role" autoComplete="organization-title" maxLength={80} className={input} />
            </label>
            <label className="text-sm sm:col-span-2">
              Monthly LLM spend <span className="text-ink-2">(optional)</span>
              <select name="spendBand" className={input} defaultValue="">
                <option value="">Prefer not to say</option>
                {SPEND_BANDS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
          </>
        )}
        {/* Honeypot, hidden from people and assistive tech. */}
        <div aria-hidden="true" className="hidden">
          <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
      </div>
      <button
        type="submit"
        disabled={status === "sending"}
        className="mt-4 rounded-md bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-60"
      >
        {status === "sending" ? "Sending…" : kind === "price-alert" ? "Alert me" : "Send report"}
      </button>
      {status === "error" && <p role="alert" className="mt-2 text-sm text-warn-ink">{message}</p>}
    </form>
  );
}
