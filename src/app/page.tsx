import { Calculator } from "@/components/Calculator";
import { MODELS, PRICING_VERSION } from "@/lib/pricing";

export default function Home() {
  const providers = new Set(MODELS.map((m) => m.provider)).size;
  return (
    <div className="space-y-10">
      <section className="max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          See what your LLM bill should be, line by line.
        </h1>
        <p className="mt-3 text-lg text-ink-2">
          Describe your workload and TokenTrim shows what a cheaper model, prompt caching and the batch API
          would save. The math is deterministic and the prices are public, so you can check every number.
        </p>
        <p className="mt-2 text-sm text-ink-2">
          {MODELS.length} models · {providers} providers · prices checked {PRICING_VERSION} · free, no signup
        </p>
      </section>
      <Calculator />
    </div>
  );
}
