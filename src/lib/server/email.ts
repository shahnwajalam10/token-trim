import "server-only";
import { Resend } from "resend";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM ?? "TokenTrim <onboarding@resend.dev>";

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendReportEmail(opts: {
  to: string;
  kind: "consult" | "price-alert";
  reportUrl: string | null;
  annualSavings: number | null;
}): Promise<{ sent: boolean }> {
  const savings =
    opts.annualSavings !== null
      ? `$${Math.round(opts.annualSavings).toLocaleString("en-US")}/year`
      : null;
  const subject =
    opts.kind === "price-alert"
      ? "You're on the TokenTrim price-drop list"
      : savings
        ? `Your LLM savings report: ${savings}`
        : "Your TokenTrim report";
  const lines = [
    opts.kind === "price-alert"
      ? "We'll email you when a price change makes your workload meaningfully cheaper. No other mail."
      : "Thanks for running TokenTrim. A Meterline engineer will reply within one business day to talk through the numbers.",
    savings ? `Estimated savings: ${savings}.` : "",
    opts.reportUrl ? `Your report: ${opts.reportUrl}` : "",
    "Estimates use public list prices; see the report for assumptions.",
  ].filter(Boolean);

  if (!resend) {
    console.info("[email:dev] would send", { to: opts.to, subject });
    return { sent: false };
  }
  const { error } = await resend.emails.send({
    from: FROM,
    to: opts.to,
    subject,
    text: lines.join("\n\n"),
    html: lines.map((l) => `<p>${esc(l)}</p>`).join(""),
  });
  if (error) {
    console.error("[email] send failed", error.message);
    return { sent: false };
  }
  return { sent: true };
}
