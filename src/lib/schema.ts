import { z } from "zod";
import { MODEL_IDS } from "./pricing";
import { QUALITY_LEVELS, TASK_TYPES } from "./types";

/** One workload line as accepted by the engine, the API and localStorage. */
export const WorkloadLineSchema = z.object({
  id: z.string().min(1).max(40),
  modelId: z.enum(MODEL_IDS),
  requestsPerMonth: z.number().int().min(0).max(10_000_000_000),
  inputTokens: z.number().int().min(0).max(2_000_000),
  outputTokens: z.number().int().min(0).max(200_000),
  taskType: z.enum(TASK_TYPES),
  quality: z.enum(QUALITY_LEVELS),
  cachedShare: z.number().min(0).max(1),
  batchableShare: z.number().min(0).max(1),
});

export const WorkloadSchema = z.object({
  lines: z.array(WorkloadLineSchema).min(1).max(20),
});
export type Workload = z.infer<typeof WorkloadSchema>;

// ── LLM intake output ────────────────────────────────────────────────────────

export const INFERABLE_FIELDS = [
  "modelId",
  "requestsPerMonth",
  "inputTokens",
  "outputTokens",
  "taskType",
  "quality",
  "cachedShare",
  "batchableShare",
] as const;
export type InferableField = (typeof INFERABLE_FIELDS)[number];

/**
 * Strict schema the LLM's JSON must satisfy. `inferred[field] = true` means the
 * user did not state the value: the model estimated or defaulted it.
 */
export const IntakeLineSchema = z.object({
  modelId: z.enum(MODEL_IDS),
  requestsPerMonth: z.number().int().min(0).max(10_000_000_000),
  inputTokens: z.number().int().min(1).max(2_000_000),
  outputTokens: z.number().int().min(1).max(200_000),
  taskType: z.enum(TASK_TYPES),
  quality: z.enum(QUALITY_LEVELS),
  cachedShare: z.number().min(0).max(1),
  batchableShare: z.number().min(0).max(1),
  inferred: z.object({
    modelId: z.boolean(),
    requestsPerMonth: z.boolean(),
    inputTokens: z.boolean(),
    outputTokens: z.boolean(),
    taskType: z.boolean(),
    quality: z.boolean(),
    cachedShare: z.boolean(),
    batchableShare: z.boolean(),
  }),
  /** Short note on what the user said, so the review screen can show it. */
  sourcePhrase: z.string().max(200),
});

export const IntakeOutputSchema = z.object({
  lines: z.array(IntakeLineSchema).min(1).max(10),
});
export type IntakeOutput = z.infer<typeof IntakeOutputSchema>;

/** Parse raw LLM text into a validated intake result. Never throws. */
export function parseIntakeOutput(
  raw: unknown,
): { ok: true; data: IntakeOutput } | { ok: false; error: string } {
  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    try {
      value = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: "LLM output was not valid JSON" };
    }
  }
  const parsed = IntakeOutputSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  }
  return { ok: true, data: parsed.data };
}

// ── Leads ───────────────────────────────────────────────────────────────────

export const SPEND_BANDS = ["<$1k", "$1k-$10k", "$10k-$50k", "$50k+"] as const;

export const LeadSchema = z.object({
  email: z.email().max(200),
  company: z.string().trim().max(120).optional().or(z.literal("")),
  role: z.string().trim().max(80).optional().or(z.literal("")),
  spendBand: z.enum(SPEND_BANDS).optional().or(z.literal("")),
  reportSlug: z.string().max(40).optional(),
  kind: z.enum(["consult", "price-alert"]),
  /** Honeypot: real users never fill this. */
  website: z.string().max(0).optional().or(z.literal("")),
});
export type Lead = z.infer<typeof LeadSchema>;
