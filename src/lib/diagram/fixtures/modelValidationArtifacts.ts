import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { parseDiagramDocument } from "../ir/schema";
import type { GenerationFixture } from "./types";
import type { LLMRuntimeConfig } from "../../server/requestModelConfig";
import { callLLMText } from "../../server/aiService";
import { planDiagram } from "../../server/diagramPlanner";

export async function acquireValidationDocument(fixture: GenerationFixture, directory: string) {
  const replay = process.env.MODEL_REPLAY_DIR;
  const responseReplay = process.env.MODEL_RESPONSE_REPLAY_DIR;
  const repairSeed = process.env.MODEL_REPAIR_SEED_DIR;
  const repairSeedResponseIndex = Number(process.env.MODEL_REPAIR_SEED_RESPONSE_INDEX || 1);
  if (!Number.isSafeInteger(repairSeedResponseIndex) || repairSeedResponseIndex < 1) {
    throw new Error("Invalid repair seed response index");
  }
  if ([replay, responseReplay, repairSeed].filter(Boolean).length > 1) {
    throw new Error("Choose document replay, response replay, or live repair seed, not multiple sources");
  }
  if (replay) {
    const document = parseDiagramDocument(JSON.parse(await readFile(join(replay, `${fixture.id}.document.json`), "utf8")));
    await saveArtifact(directory, `${fixture.id}.document.json`, document);
    return { document, model: "offline-replay", attempts: 0, elapsedMs: 0, modelCalls: 0, repair: undefined,
      timing: undefined,
      replaySourceDirectory: replay, responseReplaySourceDirectory: undefined };
  }
  const config: LLMRuntimeConfig = responseReplay ? {
    apiKey: "offline-only", baseUrl: "https://offline.invalid/v1", modelId: "offline-response-replay",
    maxTokens: 8000,
  } : {
    apiKey: process.env.LLM_API_KEY || "",
    baseUrl: (process.env.LLM_BASE_URL || "").replace(/\/$/, ""),
    modelId: process.env.MODEL_VALIDATION_MODEL_ID || process.env.LLM_MODEL_ID || "",
    maxTokens: Number(process.env.MODEL_VALIDATION_MAX_TOKENS || process.env.LLM_MAX_TOKENS || 8000),
  };
  if (!config.apiKey || !config.baseUrl || !config.modelId) throw new Error("Missing model validation configuration");
  const started = Date.now();
  const timeout = Number(process.env.REAL_MODEL_TIMEOUT_MS || 240_000);
  let calls = 0;
  let modelCalls = 0;
  const planning = await planDiagram({
    prompt: fixture.prompt, preferredKind: fixture.kind, detailLevel: "detailed",
    direction: ["sequence", "class", "mindmap"].includes(fixture.kind) ? "TD" : "LR",
  }, config, {
    signal: AbortSignal.timeout(timeout),
    repairBudget: {
      maxAttempts: Number(process.env.MODEL_PLAN_ATTEMPTS || 2),
      modelTimeoutMs: Number(process.env.MODEL_REQUEST_TIMEOUT_MS || 120_000),
    },
    callModel: async (messages, runtime, options) => {
      calls += 1;
      const captureDirectory = responseReplay || (calls === 1 ? repairSeed : undefined);
      if (!captureDirectory) modelCalls += 1;
      await saveArtifact(directory, `${fixture.id}.calls.json`, {
        planningCalls: calls, modelCalls, repairSeed, repairSeedResponseIndex: repairSeed ? repairSeedResponseIndex : undefined,
      });
      const response = captureDirectory
        ? JSON.parse(await readFile(join(captureDirectory,
          `${fixture.id}.response-${responseReplay ? calls : repairSeedResponseIndex}.json`), "utf8"))
        : await callLLMText(messages, runtime, options);
      if (typeof response?.content !== "string") throw new Error("Invalid captured model response");
      await saveArtifact(directory, `${fixture.id}.response-${calls}.json`, response);
      return response;
    },
  });
  await saveArtifact(directory, `${fixture.id}.document.json`, planning.document);
  await saveArtifact(directory, `${fixture.id}.planning-diagnostics.json`, planning.document.diagnostics);
  return { document: planning.document, model: config.modelId, attempts: planning.attempts,
    repair: planning.repair, timing: planning.timing,
    elapsedMs: Date.now() - started, modelCalls, repairSeedDirectory: repairSeed,
    replaySourceDirectory: undefined, responseReplaySourceDirectory: responseReplay };
}

export async function saveArtifact(directory: string, name: string, value: unknown): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, name), typeof value === "string" ? value : JSON.stringify(value, null, 2), "utf8");
}

export function artifactDirectory(): string {
  return join(process.cwd(), "output", "model-validation", `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`);
}
