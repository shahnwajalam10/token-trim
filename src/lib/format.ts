export function usd(n: number, opts: { cents?: boolean } = {}): string {
  const abs = Math.abs(n);
  const cents = opts.cents ?? abs < 100;
  return (n < 0 ? "-" : "") + "$" + abs.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
}

export function compactUsd(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `$${Math.round(n / 1000)}k`;
  return usd(n, { cents: false });
}

export function pct(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

export const LEVER_LABEL = {
  model: "Model choice",
  caching: "Prompt caching",
  batch: "Batch API",
  commitment: "Meterline commitment (20%)",
} as const;

export const STRATEGY_LABEL = {
  keep: "Keep model",
  downgrade: "Switch model",
  route: "Route easy traffic",
} as const;
