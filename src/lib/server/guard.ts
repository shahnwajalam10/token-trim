import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Abuse protection: per-IP rate limits and a global daily LLM spend cap.
 * Uses Upstash Redis when configured; falls back to in-process memory for
 * local dev (fine for one process, NOT for production — see ARCHITECTURE.md).
 */

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? Redis.fromEnv()
    : null;

export const LIMITS = {
  intakePerHour: Number(process.env.RATE_LIMIT_INTAKE_PER_HOUR ?? 5),
  writesPerHour: Number(process.env.RATE_LIMIT_WRITES_PER_HOUR ?? 10),
  dailyLlmCapUsd: Number(process.env.LLM_DAILY_CAP_USD ?? 2),
  maxInputChars: 1000,
};

const limiters = redis
  ? {
      intake: new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(LIMITS.intakePerHour, "1 h"), prefix: "rl:intake" }),
      writes: new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(LIMITS.writesPerHour, "1 h"), prefix: "rl:writes" }),
    }
  : null;

const memHits = new Map<string, number[]>();

export async function rateLimit(kind: "intake" | "writes", ip: string): Promise<boolean> {
  if (limiters) {
    const { success } = await limiters[kind].limit(ip);
    return success;
  }
  const max = kind === "intake" ? LIMITS.intakePerHour : LIMITS.writesPerHour;
  const key = `${kind}:${ip}`;
  const now = Date.now();
  const hits = (memHits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (hits.length >= max) return false;
  hits.push(now);
  memHits.set(key, hits);
  return true;
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

// ── Daily spend cap ─────────────────────────────────────────────────────────

const dayKey = () => `llm:spend:${new Date().toISOString().slice(0, 10)}`;
let memSpend = { day: "", micros: 0 };

/** Spend so far today in USD. */
export async function spentToday(): Promise<number> {
  if (redis) return Number((await redis.get<number>(dayKey())) ?? 0) / 1e6;
  return memSpend.day === dayKey() ? memSpend.micros / 1e6 : 0;
}

export async function underDailyCap(): Promise<boolean> {
  return (await spentToday()) < LIMITS.dailyLlmCapUsd;
}

/** Record spend in micro-dollars (integers keep INCRBY exact). */
export async function recordSpend(usd: number): Promise<void> {
  const micros = Math.ceil(usd * 1e6);
  if (redis) {
    const key = dayKey();
    await redis.incrby(key, micros);
    await redis.expire(key, 60 * 60 * 48);
    return;
  }
  if (memSpend.day !== dayKey()) memSpend = { day: dayKey(), micros: 0 };
  memSpend.micros += micros;
}
