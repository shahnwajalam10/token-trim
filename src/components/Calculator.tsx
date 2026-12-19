"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { calculate } from "@/lib/engine";
import { blankLine, EXAMPLE_TEXT, newLineId } from "@/lib/defaults";
import { MODELS, PRICING_VERSION, PROVIDER_LABEL } from "@/lib/pricing";
import { WorkloadLineSchema, type InferableField, type IntakeOutput } from "@/lib/schema";
import { QUALITY_LEVELS, TASK_TYPES, type ProviderId, type WorkloadLine } from "@/lib/types";
import { LeadForm } from "./LeadForm";
import { Results } from "./Results";

const STORAGE_KEY = "tokentrim:workload:v1";
const MAX_CHARS = 1000;

type Inferred = Record<string, InferableField[]>;

// Fixed ids so server and client render identically before localStorage loads.
const INITIAL: WorkloadLine[] = [
  { id: "ex1", modelId: "gpt-6.3-astra", requestsPerMonth: 40_000, inputTokens: 2500, outputTokens: 400, taskType: "chat", quality: "high", cachedShare: 0.7, batchableShare: 0 },
  { id: "ex2", modelId: "claude-opus-5-5", requestsPerMonth: 200_000, inputTokens: 600, outputTokens: 20, taskType: "classification", quality: "high", cachedShare: 0, batchableShare: 1 },
];

const PROVIDERS = [...new Set(MODELS.map((m) => m.provider))] as ProviderId[];

export function Calculator() {
  const [lines, setLines] = useState<WorkloadLine[]>(INITIAL);
  const [inferred, setInferred] = useState<Inferred>({});
  const [loaded, setLoaded] = useState(false);

  // Restore saved state after mount; ignore anything that no longer validates.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { lines?: unknown[]; inferred?: Inferred };
        const valid = (saved.lines ?? []).flatMap((l) => {
          const p = WorkloadLineSchema.safeParse(l);
          return p.success ? [p.data] : [];
        });
        if (valid.length) {
          // One-time sync from an external store (localStorage) after hydration.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setLines(valid);
          setInferred(saved.inferred ?? {});
        }
      }
    } catch {
      /* corrupted storage: start fresh */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify({ lines, inferred }));
  }, [lines, inferred, loaded]);

  const deferred = useDeferredValue(lines);
  const validLines = useMemo(() => deferred.filter((l) => WorkloadLineSchema.safeParse(l).success), [deferred]);
  const result = useMemo(
    () => (validLines.length ? calculate(validLines, undefined, PRICING_VERSION) : null),
    [validLines],
  );

  // Any edit invalidates a previously shared link.
  const [share, setShare] = useState<{ slug: string; forKey: string } | null>(null);
  const linesKey = JSON.stringify(validLines);
  const slug = share?.forKey === linesKey ? share.slug : undefined;

  function update(id: string, field: keyof WorkloadLine, value: string | number) {
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, [field]: value } : l)));
    setInferred((inf) =>
      inf[id] ? { ...inf, [id]: inf[id].filter((f) => f !== field) } : inf,
    );
  }

  function applyIntake(out: IntakeOutput["lines"]) {
    const next: WorkloadLine[] = [];
    const inf: Inferred = {};
    for (const l of out) {
      const id = newLineId();
      const { inferred: flags, sourcePhrase: _s, ...rest } = l;
      void _s;
      next.push({ id, ...rest });
      inf[id] = (Object.keys(flags) as InferableField[]).filter((f) => flags[f]);
    }
    setLines(next);
    setInferred(inf);
  }

  async function saveReport(): Promise<string | undefined> {
    if (slug) return slug;
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lines: validLines }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) throw new Error(json?.message ?? "Could not save");
    setShare({ slug: json.slug, forKey: linesKey });
    return json.slug as string;
  }

  return (
    <div className="space-y-10">
      <Intake onResult={applyIntake} />

      <section aria-labelledby="form-h" id="workload">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="form-h" className="text-lg font-semibold">Your workload</h2>
          <p className="text-sm text-ink-2" aria-live="polite">
            {loaded ? "Saved in this browser automatically." : ""}
          </p>
        </div>
        <div className="mt-3 space-y-4">
          {lines.map((l, i) => (
            <LineEditor
              key={l.id}
              index={i}
              line={l}
              inferred={inferred[l.id] ?? []}
              onChange={(f, v) => update(l.id, f, v)}
              onRemove={lines.length > 1 ? () => setLines((ls) => ls.filter((x) => x.id !== l.id)) : undefined}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLines((ls) => (ls.length < 20 ? [...ls, blankLine()] : ls))}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm"
          >
            + Add line
          </button>
          <button
            type="button"
            onClick={() => {
              setLines(INITIAL.map((l) => ({ ...l, id: newLineId() })));
              setInferred({});
            }}
            className="rounded-md px-3 py-2 text-sm text-accent underline"
          >
            Reset to example
          </button>
        </div>
      </section>

      {result ? (
        <section aria-labelledby="res-h" className="space-y-6">
          <h2 id="res-h" className="text-lg font-semibold">Your results</h2>
          <Results result={result} lines={validLines} />
          <ShareBox slug={slug} onCreate={saveReport} />
          <LeadForm kind={result.verdict === "small" ? "price-alert" : "consult"} reportSlug={slug} getSlug={saveReport} />
        </section>
      ) : (
        <p role="status" className="text-ink-2">Fix the highlighted fields to see results.</p>
      )}
    </div>
  );
}

// â”€â”€ Plain-English intake â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Intake({ onResult }: { onResult: (lines: IntakeOutput["lines"]) => void }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("loading");
    const res = await fetch("/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.ok) {
      onResult(json.lines);
      setState("ok");
      setMsg("Done. Fields marked â€œAI guessâ€ were estimated: check them below, they're editable.");
    } else {
      setState("error");
      setMsg(json?.message ?? "AI intake is unavailable right now. Please use the form below.");
    }
  }

  return (
    <section aria-labelledby="intake-h" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="intake-h" className="text-lg font-semibold">Describe it in plain English</h2>
      <form onSubmit={submit} className="mt-2">
        <label htmlFor="intake" className="text-sm text-ink-2">
          Which models, roughly how much traffic, and what for. We&apos;ll fill the form; you check it.
        </label>
        <textarea
          id="intake"
          value={text}
          maxLength={MAX_CHARS}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder={EXAMPLE_TEXT}
          className="mt-2 w-full rounded-md border border-line bg-surface p-3"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={state === "loading" || text.trim().length < 10}
            className="rounded-md bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-60"
          >
            {state === "loading" ? "Readingâ€¦" : "Fill the form for me"}
          </button>
          <button type="button" onClick={() => setText(EXAMPLE_TEXT)} className="text-sm text-accent underline">
            Use an example
          </button>
          <span className="tabular ml-auto text-xs text-ink-2">{text.length}/{MAX_CHARS}</span>
        </div>
        <p
          role={state === "error" ? "alert" : "status"}
          className={`mt-2 text-sm ${state === "error" ? "text-warn-ink" : "text-good"}`}
        >
          {state === "error" || state === "ok" ? msg : ""}
          {state === "error" && (
            <>
              {" "}
              <a href="#workload" className="underline">Go to the form</a>
            </>
          )}
        </p>
      </form>
    </section>
  );
}

// â”€â”€ One line of the manual form â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function LineEditor({
  index,
  line,
  inferred,
  onChange,
  onRemove,
}: {
  index: number;
  line: WorkloadLine;
  inferred: InferableField[];
  onChange: (field: keyof WorkloadLine, value: string | number) => void;
  onRemove?: () => void;
}) {
  const base = `l${index}`;
  const isInf = (f: InferableField) => inferred.includes(f);
  const box = (f: InferableField) =>
    `mt-1 w-full rounded-md border bg-surface px-2 py-2 ${isInf(f) ? "border-warn-ink bg-warn-bg" : "border-line"}`;
  const tag = (f: InferableField) =>
    isInf(f) ? <span className="ml-1 rounded bg-warn-bg px-1 text-xs text-warn-ink">AI guess</span> : null;

  const num = (f: "requestsPerMonth" | "inputTokens" | "outputTokens", label: string, max: number) => {
    const invalid = !Number.isInteger(line[f]) || line[f] < 0 || line[f] > max;
    return (
      <label className="text-sm" htmlFor={`${base}-${f}`}>
        {label}{tag(f)}
        <input
          id={`${base}-${f}`}
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          step={1}
          value={Number.isNaN(line[f]) ? "" : line[f]}
          aria-invalid={invalid}
          onChange={(e) => onChange(f, e.target.value === "" ? NaN : Math.round(Number(e.target.value)))}
          className={box(f)}
        />
      </label>
    );
  };

  const share = (f: "cachedShare" | "batchableShare", label: string, hint: string) => (
    <label className="text-sm" htmlFor={`${base}-${f}`}>
      {label}{tag(f)}
      <span className="block text-xs text-ink-2">{hint}</span>
      <span className="flex items-center gap-1">
        <input
          id={`${base}-${f}`}
          type="number"
          min={0}
          max={100}
          step={5}
          value={Number.isNaN(line[f]) ? "" : Math.round(line[f] * 100)}
          onChange={(e) => onChange(f, e.target.value === "" ? NaN : Math.min(100, Math.max(0, Number(e.target.value))) / 100)}
          className={box(f)}
        />
        <span aria-hidden="true">%</span>
      </span>
    </label>
  );

  return (
    <fieldset className="rounded-lg border border-line bg-surface p-4">
      <legend className="px-1 text-sm font-semibold">Line {index + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm sm:col-span-2" htmlFor={`${base}-model`}>
          Model{tag("modelId")}
          <select id={`${base}-model`} value={line.modelId} onChange={(e) => onChange("modelId", e.target.value)} className={box("modelId")}>
            {PROVIDERS.map((p) => (
              <optgroup key={p} label={PROVIDER_LABEL[p]}>
                {MODELS.filter((m) => m.provider === p).map((m) => (
                  <option key={m.id} value={m.id}>{m.label} ({m.lineup})</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-sm" htmlFor={`${base}-task`}>
          Task type{tag("taskType")}
          <select id={`${base}-task`} value={line.taskType} onChange={(e) => onChange("taskType", e.target.value)} className={box("taskType")}>
            {TASK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="text-sm" htmlFor={`${base}-quality`}>
          Quality needed{tag("quality")}
          <select id={`${base}-quality`} value={line.quality} onChange={(e) => onChange("quality", e.target.value)} className={box("quality")}>
            {QUALITY_LEVELS.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
        </label>
        {num("requestsPerMonth", "Requests / month", 10_000_000_000)}
        {num("inputTokens", "Input tokens / request", 2_000_000)}
        {num("outputTokens", "Output tokens / request", 200_000)}
        <div className="hidden lg:block" />
        {share("cachedShare", "Repeated prefix", "Share of input that's the same every time")}
        {share("batchableShare", "Batchable", "Share of requests that can wait â‰¤24h")}
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} className="mt-3 text-sm text-accent underline">
          Remove line {index + 1}
        </button>
      )}
    </fieldset>
  );
}

// â”€â”€ Share â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function ShareBox({ slug, onCreate }: { slug?: string; onCreate: () => Promise<string | undefined> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const url = slug && typeof window !== "undefined" ? `${window.location.origin}/r/${slug}` : "";

  async function create() {
    setBusy(true);
    setErr("");
    try {
      await onCreate();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save");
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="share-h" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="share-h" className="font-semibold">Share this report</h2>
      <p className="text-sm text-ink-2">Public link with your numbers only. No email or company is ever shown.</p>
      {url ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <label htmlFor="share-url" className="sr-only">Report link</label>
          <input id="share-url" ref={inputRef} readOnly value={url} className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm" onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-ink"
            onClick={async () => {
              await navigator.clipboard?.writeText(url).catch(() => inputRef.current?.select());
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <a
            className="rounded-md border border-line px-3 py-2 text-sm"
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Here's what my LLM bill should be:")}&url=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Post on X
          </a>
        </div>
      ) : (
        <button type="button" onClick={create} disabled={busy} className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-60">
          {busy ? "Savingâ€¦" : "Create share link"}
        </button>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-warn-ink">{err}</p>}
    </section>
  );
}
