import { ImageResponse } from "next/og";
import { usd } from "@/lib/format";
import { getReport } from "@/lib/server/store";

export const ogSize = { width: 1200, height: 630 };

/** Shared renderer for opengraph-image and twitter-image. */
export async function renderReportImage(slug: string) {
  const report = await getReport(slug);
  const annual = report ? usd(report.result.annualSavings, { cents: false }) : null;
  const current = report ? usd(report.result.currentMonthly, { cents: false }) : null;
  const optimized = report ? usd(report.result.optimizedMonthly, { cents: false }) : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          padding: 72, background: "#0e3d7e", color: "white", fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 36, display: "flex" }}>
          Token<span style={{ color: "#84b9f3" }}>Trim</span>
        </div>
        {annual ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 40, opacity: 0.85 }}>Possible LLM API savings</div>
            <div style={{ fontSize: 150, fontWeight: 700, lineHeight: 1.05 }}>{annual}/yr</div>
            <div style={{ fontSize: 36, opacity: 0.85, marginTop: 12 }}>
              {current}/mo → {optimized}/mo
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 80, fontWeight: 700 }}>What should your LLM bill be?</div>
        )}
        <div style={{ fontSize: 28, opacity: 0.75 }}>Free estimate by Meterline · tokentrim</div>
      </div>
    ),
    ogSize,
  );
}
