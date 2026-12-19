import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { MODELS, MODEL_IDS, PROVIDER_LABEL } from "../pricing";
import { CAPABILITY_LABEL } from "../tiers";
import { INFERABLE_FIELDS, parseIntakeOutput, type IntakeOutput } from "../schema";
import { QUALITY_LEVELS, TASK_TYPES } from "../types";

/** The ONLY place an LLM is used in TokenTrim. Prompt text is mirrored in PROMPTS.md. */

export const INTAKE_MODEL = "claude-haiku-5-5";
// Haiku 5.5 list price, USD per 1M tokens (≤100K prompt). Used for the daily spend counter.
const PRICE_IN = 0.1;
const PRICE_OUT = 0.5;
export const INTAKE_MAX_TOKENS = 2000;

export function aiIntakeEnabled(): boolean {
  return process.env.AI_INTAKE_ENABLED !== "false" && !!process.env.ANTHROPIC_API_KEY;
}

const catalog = MODELS.map(
  (m) => `- ${m.id}: ${m.label} (${PROVIDER_LABEL[m.provider]}, ${m.lineup}, ${CAPABILITY_LABEL[m.capability]})`,
).join("\n");

export const SYSTEM_PROMPT = `You convert a plain-English description of an LLM API workload into JSON for a cost calculator.

Output ONLY JSON matching the provided schema. One "line" per distinct workload (different model or different task). Max 10 lines.

Model catalog (modelId must be one of these exact ids):
${catalog}

Mapping rules:
- Map vague or old model names to the closest CURRENT model in the catalog by provider and class: "GPT-4-class", "GPT-4o", "gpt-5" → the OpenAI flagship or mid model; "Claude", "Sonnet" → claude-sonnet-5-5; "Opus" → claude-opus-5-5; "Haiku" → claude-haiku-5-5; "Gemini Pro" → gemini-4-carbon; "Gemini Flash" → gemini-4-hydrogen; "Llama" or "open-source on Groq" → openai/gpt-oss-120b. If no provider is named at all, use gpt-6.2-sol and mark modelId inferred.
- requestsPerMonth: convert to a monthly count. "per day" × 30, "per week" × 4.3, "nightly job" = 30 runs/month × items per run. "40k chats" with no period means 40,000 per month.
- taskType: one of ${TASK_TYPES.join(", ")}. Tagging/routing/labelling tickets = classification. Pulling fields from documents = extraction. Q&A over docs = rag. Support chat = chat.
- quality: one of ${QUALITY_LEVELS.join(", ")}. Default "high" unless the user says accuracy is critical ("best") or "good enough"/"cheap is fine" ("good-enough").

Token estimates when not stated (per request):
- Short chat turn: 800 input, 300 output. Support chat with a long system prompt: 2,500 input, 400 output.
- "Long system prompt" adds ~2,000 input tokens. RAG with retrieved docs: 4,000 input, 400 output.
- Ticket/email classification: 600 input, 20 output. Extraction from a document page: 1,500 input, 300 output.
- Summarization of a long document: 8,000 input, 500 output. Code assistant: 3,000 input, 800 output.

Shares (0 to 1):
- cachedShare = fraction of INPUT tokens that is an identical repeated prefix across requests (system prompt, few-shot examples, shared docs). Long system prompt → 0.6–0.8. Unknown → 0.3.
- batchableShare = fraction of requests that could wait up to 24h. Nightly jobs, backfills, offline tagging → 1. Live user chat → 0. Unknown → 0.

For EVERY field set inferred.<field> = true if the user did not state it explicitly (you estimated, mapped or defaulted it), false if they stated it.
sourcePhrase: quote the part of the user's text that this line came from (≤200 chars).
If the text does not describe an LLM workload at all, return a single line with modelId "gpt-6.2-sol", requestsPerMonth 0 and all inferred flags true.`;

/** JSON schema for structured outputs. Range checks are enforced afterwards by Zod. */
export const INTAKE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["lines"],
  properties: {
    lines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [...INFERABLE_FIELDS, "inferred", "sourcePhrase"],
        properties: {
          modelId: { type: "string", enum: [...MODEL_IDS] },
          requestsPerMonth: { type: "integer" },
          inputTokens: { type: "integer" },
          outputTokens: { type: "integer" },
          taskType: { type: "string", enum: [...TASK_TYPES] },
          quality: { type: "string", enum: [...QUALITY_LEVELS] },
          cachedShare: { type: "number" },
          batchableShare: { type: "number" },
          inferred: {
            type: "object",
            additionalProperties: false,
            required: [...INFERABLE_FIELDS],
            properties: Object.fromEntries(INFERABLE_FIELDS.map((f) => [f, { type: "boolean" }])),
          },
          sourcePhrase: { type: "string" },
        },
      },
    },
  },
} as const;

export type IntakeResult =
  | { ok: true; data: IntakeOutput; costUsd: number; attempts: number }
  | { ok: false; error: string; costUsd: number; attempts: number };

let client: Anthropic | null = null;

/** Call the LLM, validate with Zod, retry once on invalid output. */
export async function runIntake(text: string): Promise<IntakeResult> {
  client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });
  let costUsd = 0;
  let lastError = "unknown error";

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await client.messages.create({
        model: INTAKE_MODEL,
        max_tokens: INTAKE_MAX_TOKENS,
        system: SYSTEM_PROMPT,
        output_config: { effort: "low", format: { type: "json_schema", schema: INTAKE_JSON_SCHEMA } },
        messages: [{ role: "user", content: `Workload description:\n"""\n${text}\n"""` }],
      });
      costUsd += (res.usage.input_tokens * PRICE_IN + res.usage.output_tokens * PRICE_OUT) / 1e6;

      if (res.stop_reason === "refusal") return { ok: false, error: "model refused", costUsd, attempts: attempt };
      if (res.stop_reason === "max_tokens") {
        lastError = "output truncated";
        continue;
      }
      const textOut = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const parsed = parseIntakeOutput(textOut);
      if (parsed.ok) return { ok: true, data: parsed.data, costUsd, attempts: attempt };
      lastError = parsed.error;
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) lastError = "provider rate limit";
      else if (err instanceof Anthropic.APIError) lastError = `provider error ${err.status ?? ""}`.trim();
      else lastError = "network error";
    }
  }
  return { ok: false, error: lastError, costUsd, attempts: 2 };
}
