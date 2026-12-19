import { NextResponse } from "next/server";
import { calculate } from "@/lib/engine";
import { PRICING_VERSION } from "@/lib/pricing";
import { WorkloadSchema } from "@/lib/schema";
import { clientIp, rateLimit } from "@/lib/server/guard";
import { saveReport } from "@/lib/server/store";

/** Save a report. The result is recomputed server-side: client numbers are never trusted. */
export async function POST(req: Request) {
  if (!(await rateLimit("writes", clientIp(req)))) {
    return NextResponse.json({ ok: false, message: "Too many reports this hour." }, { status: 429 });
  }
  const parsed = WorkloadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid workload." }, { status: 400 });
  }
  const result = calculate(parsed.data.lines, undefined, PRICING_VERSION);
  try {
    const slug = await saveReport(parsed.data, result);
    return NextResponse.json({ ok: true, slug });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ok: false, message: "Could not save the report." }, { status: 500 });
  }
}
