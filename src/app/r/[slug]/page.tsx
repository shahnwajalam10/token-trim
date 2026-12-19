import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LeadForm } from "@/components/LeadForm";
import { Results } from "@/components/Results";
import { usd } from "@/lib/format";
import { PRICING_VERSION } from "@/lib/pricing";
import { getReport } from "@/lib/server/store";

type ReportPageProps = Pick<PageProps<"/r/[slug]">, "params">;

export async function generateMetadata({ params }: PageProps<"/r/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const report = await getReport(slug);
  if (!report) return { title: "Report not found" };
  const annual = usd(report.result.annualSavings, { cents: false });
  const title = `${annual}/year in LLM savings`;
  const description = `This workload spends ${usd(report.result.currentMonthly, { cents: false })}/month on LLM APIs and could save ${annual} a year. Run your own free estimate on TokenTrim.`;
  return {
    title,
    description,
    openGraph: { title, description, type: "article", url: `/r/${slug}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function ReportPage({ params }: ReportPageProps) {
  return (
    <Suspense
      fallback={<p className="text-sm text-ink-2" role="status">Loading shared report…</p>}
    >
      <ReportContent params={params} />
    </Suspense>
  );
}

async function ReportContent({ params }: ReportPageProps) {
  const { slug } = await params;
  const report = await getReport(slug);
  if (!report) notFound();
  const { result, input } = report;

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm text-ink-2">Shared TokenTrim report · created {report.createdAt.slice(0, 10)}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          {usd(result.annualSavings, { cents: false })} a year in possible LLM savings
        </h1>
        {report.pricingVersion !== PRICING_VERSION && (
          <p className="mt-2 rounded-md bg-warn-bg p-3 text-sm text-warn-ink">
            Calculated with prices from {report.pricingVersion}. Prices have changed since: run it again for current numbers.
          </p>
        )}
      </header>
      <Results result={result} lines={input.lines} />
      <LeadForm kind={result.verdict === "small" ? "price-alert" : "consult"} reportSlug={slug} />
      <p>
        <Link href="/" className="font-medium text-accent underline">Estimate your own workload →</Link>
      </p>
    </div>
  );
}
