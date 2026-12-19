import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, LIMITS, rateLimit, recordSpend, underDailyCap } from "@/lib/server/guard";
import { aiIntakeEnabled, runIntake } from "@/lib/server/intake";

const Body = z.object({ text: z.string() });

/**
 * Plain-English intake. Order: feature flag → rate limit → length → daily cap → LLM → Zod.
 * Every failure returns `fallback: true` so the client shows the manual form.
 */
export async function POST(req: Request) {
  const fail = (status: number, message: string) =>
    NextResponse.json({ ok: false, fallback: true, message }, { status });

  if (!aiIntakeEnabled()) return fail(503, "AI intake is turned off. Please use the form below.");

  if (!(await rateLimit("intake", clientIp(req)))) {
    return fail(429, `You've used AI intake ${LIMITS.intakePerHour} times this hour. Use the form below, or try later.`);
  }

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "Send { text }.");
  const text = body.data.text.trim();
  if (text.length < 10) return fail(400, "Describe your workload in a sentence or two.");
  if (text.length > LIMITS.maxInputChars) return fail(413, `Keep it under ${LIMITS.maxInputChars} characters.`);

  if (!(await underDailyCap())) return fail(503, "AI intake is paused for today. The form below still works.");

  const result = await runIntake(text);
  await recordSpend(result.costUsd);

  if (!result.ok) {
    console.warn("[intake] failed", { error: result.error, attempts: result.attempts });
    return fail(502, "We couldn't read that description reliably. Please fill in the form below.");
  }
  return NextResponse.json({ ok: true, lines: result.data.lines });
}
