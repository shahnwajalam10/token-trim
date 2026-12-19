import { ASSUMPTIONS } from "@/lib/engine";
import { getModel, PROVIDER_LABEL } from "@/lib/pricing";
import { LEVER_LABEL, STRATEGY_LABEL, pct, usd } from "@/lib/format";
import type { Lever, ReportResult, WorkloadLine } from "@/lib/types";

const label = (id: string) => getModel(id)?.label ?? id;

/** Presentational only (no hooks), so it renders both in the calculator and on /r/[slug]. */
export function Results({ result, lines }: { result: ReportResult; lines: WorkloadLine[] }) {
  return (
    <div className="space-y-8">
      <Kpis result={result} />
      <Verdict result={result} />
      <LeverChart result={result} />
      <LineBreakdown result={result} lines={lines} />
    </div>
  );
}

function Kpis({ result }: { result: ReportResult }) {
  const tiles = [
    { k: "Current monthly spend", v: usd(result.currentMonthly) },
    { k: "Optimized monthly spend", v: usd(result.optimizedMonthly) },
    { k: "Annual savings", v: usd(result.annualSavings), sub: `${pct(result.monthlySavings, result.currentMonthly)} lower` },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {tiles.map((t, i) => (
        <div key={t.k} className="rounded-lg border border-line bg-surface p-4">
          <dt className="text-sm text-ink-2">{t.k}</dt>
          <dd className={`tabular mt-1 font-semibold ${i === 2 ? "text-3xl text-good" : "text-2xl"}`}>{t.v}</dd>
          {t.sub && <dd className="text-sm text-ink-2">{t.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Verdict({ result }: { result: ReportResult }) {
  if (result.verdict === "big") {
    return (
      <section aria-labelledby="cta-h" className="rounded-lg bg-cta-bg p-6 text-white">
        <h2 id="cta-h" className="text-xl font-semibold">
          You could save {usd(result.monthlySavings, { cents: false })} a month. Let Meterline do it for you.
        </h2>
        <p className="mt-2 max-w-2xl text-white/90">
          Meterline routes, caches and batches your traffic automatically, and gives you the 20% committed rate
          without a minimum-spend contract. Leave your email below and an engineer will walk through this report with you.
        </p>
        <a href="#lead" className="mt-4 inline-block rounded-md bg-white px-4 py-2 font-medium text-cta-bg">
          Talk to Meterline
        </a>
      </section>
    );
  }
  if (result.verdict === "small") {
    return (
      <section aria-labelledby="honest-h" className="rounded-lg bg-warn-bg p-5 text-warn-ink">
        <h2 id="honest-h" className="font-semibold">Honest answer: you&apos;re already spending efficiently.</h2>
        <p className="mt-1">
          We found {usd(result.monthlySavings)} a month in savings, which isn&apos;t worth a migration. Prices drop often,
          though: sign up below and we&apos;ll tell you when a change makes your workload meaningfully cheaper.
        </p>
      </section>
    );
  }
  return null;
}

const LEVERS: Lever[] = ["model", "caching", "batch", "commitment"];

function LeverChart({ result }: { result: ReportResult }) {
  const vals = LEVERS.map((l) => ({ l, v: Math.max(0, result.savingsByLever[l]) }));
  const max = Math.max(...vals.map((x) => x.v), 1e-9);
  return (
    <section aria-labelledby="chart-h" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="chart-h" className="font-semibold">Monthly savings by lever</h2>
      <p className="text-sm text-ink-2">
        Applied in this order: model, caching, batch, commitment. Each bar is the saving from that step alone, so the
        bars add up to the total.
      </p>
      <ul className="mt-4 space-y-3" aria-hidden="true">
        {vals.map(({ l, v }) => (
          <li key={l} className="grid grid-cols-[9.5rem_1fr] items-center gap-3 sm:grid-cols-[13rem_1fr]">
            <span className="text-sm">{LEVER_LABEL[l]}</span>
            <span className="flex items-center gap-2" title={`${LEVER_LABEL[l]}: ${usd(v)} per month`}>
              <span
                className="h-5 rounded-r bg-series-1"
                style={{ width: `${(v / max) * 80}%`, minWidth: v > 0 ? 2 : 0 }}
              />
              <span className="tabular text-sm">{usd(v)}</span>
            </span>
          </li>
        ))}
      </ul>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-accent">Show as table</summary>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">Monthly savings by lever</caption>
          <thead>
            <tr><th scope="col" className="py-1">Lever</th><th scope="col" className="py-1 text-right">Monthly saving</th></tr>
          </thead>
          <tbody className="tabular">
            {vals.map(({ l, v }) => (
              <tr key={l} className="border-t border-line">
                <th scope="row" className="py-1 font-normal">{LEVER_LABEL[l]}</th>
                <td className="py-1 text-right">{usd(v)}</td>
              </tr>
            ))}
            <tr className="border-t border-line font-semibold">
              <th scope="row" className="py-1">Total</th>
              <td className="py-1 text-right">{usd(result.monthlySavings)}</td>
            </tr>
          </tbody>
        </table>
      </details>
      {/* Screen readers get the table semantics without opening <details>. */}
      <p className="sr-only">
        {vals.map(({ l, v }) => `${LEVER_LABEL[l]}: ${usd(v)} per month.`).join(" ")}
      </p>
    </section>
  );
}

function LineBreakdown({ result, lines }: { result: ReportResult; lines: WorkloadLine[] }) {
  return (
    <section aria-labelledby="lines-h" className="space-y-4">
      <h2 id="lines-h" className="text-lg font-semibold">Per-line breakdown</h2>
      {result.lines.map((r, i) => {
        const input = lines.find((l) => l.id === r.lineId);
        const rec =
          r.strategy === "route"
            ? `${pct(ASSUMPTIONS.routingEasyShare, 1)} →${label(r.recommendedModelIds[0])}, rest stays on ${label(r.recommendedModelIds[1])}`
            : label(r.recommendedModelIds[0]);
        return (
          <article key={r.lineId} className="rounded-lg border border-line bg-surface p-5">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                Line {i + 1}: {label(r.currentModelId)}
                {input && (
                  <span className="font-normal text-ink-2">
                    {" "}· {input.taskType}, {input.requestsPerMonth.toLocaleString("en-US")} req/mo
                  </span>
                )}
              </h3>
              <p className="tabular text-sm">
                {usd(r.currentCost)} → <strong>{usd(r.optimizedCost)}</strong>/mo
              </p>
            </header>
            <p className="mt-2 text-sm">
              <span className="font-medium">{STRATEGY_LABEL[r.strategy]}:</span> {rec}
            </p>
            <dl className="tabular mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {LEVERS.map((l) => (
                <div key={l}>
                  <dt className="text-ink-2">{LEVER_LABEL[l]}</dt>
                  <dd>{usd(Math.max(0, r.savings[l]))}</dd>
                </div>
              ))}
            </dl>
            <h4 className="mt-4 text-sm font-medium">Top model options meeting your quality bar</h4>
            <ol className="mt-1 space-y-1 text-sm">
              {r.topOptions.map((o, k) => {
                const m = getModel(o.modelId);
                return (
                  <li key={o.modelId} className="tabular flex justify-between gap-2 border-t border-line pt-1">
                    <span>
                      {k + 1}. {m?.label ?? o.modelId}{" "}
                      <span className="text-ink-2">({m ? PROVIDER_LABEL[m.provider] : ""})</span>
                      {o.modelId === r.currentModelId && <span className="text-ink-2"> · current</span>}
                    </span>
                    <span>
                      {usd(o.monthlyCost)}/mo{" "}
                      <span className="text-ink-2">({o.savingsVsCurrent >= 0 ? "−" : "+"}{pct(Math.abs(o.savingsVsCurrent), r.currentCost)})</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-1 text-xs text-ink-2">Option costs include caching and batch, before the commitment discount.</p>
            {r.notes.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">
                {r.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
          </article>
        );
      })}
    </section>
  );
}
