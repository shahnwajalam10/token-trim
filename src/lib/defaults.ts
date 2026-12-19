import type { WorkloadLine } from "./types";

let counter = 0;
export function newLineId(): string {
  counter += 1;
  return `l${Date.now().toString(36)}${counter}`;
}

export function blankLine(): WorkloadLine {
  return {
    id: newLineId(),
    modelId: "gpt-6.3-astra",
    requestsPerMonth: 50_000,
    inputTokens: 1500,
    outputTokens: 300,
    taskType: "chat",
    quality: "high",
    cachedShare: 0.5,
    batchableShare: 0,
  };
}

/** Example used for the "Try an example" button. */
export function exampleWorkload(): WorkloadLine[] {
  return [
    {
      id: newLineId(), modelId: "gpt-6.3-astra", requestsPerMonth: 40_000, inputTokens: 2500, outputTokens: 400,
      taskType: "chat", quality: "high", cachedShare: 0.7, batchableShare: 0,
    },
    {
      id: newLineId(), modelId: "claude-opus-5-5", requestsPerMonth: 200_000, inputTokens: 600, outputTokens: 20,
      taskType: "classification", quality: "high", cachedShare: 0, batchableShare: 1,
    },
  ];
}

export const EXAMPLE_TEXT =
  "Support bot on a GPT-4-class model, about 40k chats a month with a long system prompt. Plus a nightly job that tags 200k tickets with Claude Opus.";
