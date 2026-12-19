import { NextResponse } from "next/server";
import { LeadSchema } from "@/lib/schema";
import { sendReportEmail } from "@/lib/server/email";
import { clientIp, rateLimit } from "@/lib/server/guard";
import { getReport, saveLead } from "@/lib/server/store";

export async function POST(req: Request) {
  if (!(await rateLimit("writes", clientIp(req)))) {
    return NextResponse.json({ ok: false, message: "Too many requests this hour." }, { status: 429 });
  }
  const parsed = LeadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Please enter a valid email." }, { status: 400 });
  }
  const lead = parsed.data;
  // Honeypot filled → pretend success, store nothing.
  if (lead.website) return NextResponse.json({ ok: true });

  const report = lead.reportSlug ? await getReport(lead.reportSlug) : null;
  try {
    await saveLead({
      email: lead.email.toLowerCase(),
      company: lead.company || null,
      role: lead.role || null,
      spendBand: lead.spendBand || null,
      kind: lead.kind,
      reportSlug: report?.slug ?? null,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false, message: "Could not save. Please try again." }, { status: 500 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
  const { sent } = await sendReportEmail({
    to: lead.email,
    kind: lead.kind,
    reportUrl: report ? `${origin}/r/${report.slug}` : null,
    annualSavings: report?.result.annualSavings ?? null,
  });
  return NextResponse.json({ ok: true, emailSent: sent });
}
