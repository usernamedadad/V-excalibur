import { DiagramPlanningError, planDiagram, type DiagramPlanStageEvent } from "@/lib/server/diagramPlanner";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { isUsableDiagramDraft, resolveDiagramDraftSettings } from "@/lib/server/diagramDraftPolicy";
import { resolvePlanningRepairBudget } from "@/lib/diagram/planning/repairPolicy";
import { diagramPlanRequestSchema } from "@/lib/server/validation";

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:diagram-plan:${getRequestIp(request)}`, 30, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "AI 请求过于频繁，请稍后重试" }, { status: 429 });
    }

    const parsed = diagramPlanRequestSchema.safeParse(await readJsonBody(request, 280_000));
    if (!parsed.success) {
      return Response.json({
        success: false,
        message: "绘图请求格式不正确",
        details: parsed.error.issues.slice(0, 10).map((issue) => issue.message),
      }, { status: 400 });
    }

    const config = resolveLlmConfig(request);
    return createPlanningStream(request, parsed.data, config);
  } catch (error) {
    return requestErrorResponse(error) ||
      Response.json({ success: false, message: "绘图规划服务暂时不可用" }, { status: 500 });
  }
}

function createPlanningStream(
  request: Request,
  input: Parameters<typeof planDiagram>[0],
  config: Parameters<typeof planDiagram>[1],
): Response {
  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const draftController = new AbortController();
  const abort = () => {
    abortController.abort();
    draftController.abort();
  };
  request.signal.addEventListener("abort", abort, { once: true });
  let closed = false;
  let finalReady = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      try {
        const configuredTimeout = Number(process.env.LLM_PLAN_MODEL_TIMEOUT_MS);
        const budget = resolvePlanningRepairBudget(Number.isSafeInteger(configuredTimeout) && configuredTimeout > 0
          ? { modelTimeoutMs: configuredTimeout } : {});
        send("budget", { maxAttempts: budget.maxAttempts, modelTimeoutMs: budget.modelTimeoutMs });
        const draft = resolveDiagramDraftSettings(config);
        if (draft) {
          send("draft-start", { modelId: draft.config.modelId });
          const startedAt = Date.now();
          void planDiagram(input, draft.config, {
            signal: draftController.signal,
            repairBudget: { maxAttempts: 1, modelTimeoutMs: draft.timeoutMs },
          }).then((result) => {
            if (finalReady || draftController.signal.aborted) return;
            if (isUsableDiagramDraft(result.document)) {
              send("draft", { document: result.document, elapsedMs: Date.now() - startedAt });
            } else {
              send("draft-end", { elapsedMs: Date.now() - startedAt, usable: false });
            }
          }).catch(() => {
            if (!finalReady && !draftController.signal.aborted) {
              send("draft-end", { elapsedMs: Date.now() - startedAt, usable: false });
            }
          });
        }
        const result = await planDiagram(input, config, {
          repairBudget: budget,
          signal: abortController.signal,
          onStage: (event) => sendStage(send, event),
        });
        finalReady = true;
        draftController.abort();
        send("complete", {
          document: result.document,
          attempts: result.attempts,
          capabilities: result.capabilities,
          timing: result.timing,
        });
      } catch (error) {
        if (!closed && !isAbortError(error)) {
          send("error", serializePlanningError(error));
        }
      } finally {
        finalReady = true;
        draftController.abort();
        request.signal.removeEventListener("abort", abort);
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
    cancel() {
      closed = true;
      abort();
      request.signal.removeEventListener("abort", abort);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function sendStage(send: (event: string, data: unknown) => void, event: DiagramPlanStageEvent) {
  if (event.type !== "plan") {
    send(event.type, event.data);
    return;
  }
  const { plan } = event.data;
  send("plan", {
    title: plan.title,
    kind: plan.kind,
    nodeCount: plan.nodes.length,
    containerCount: plan.containers.length,
    edgeCount: plan.edges.length,
  });
}

function serializePlanningError(error: unknown) {
  if (error instanceof DiagramPlanningError) {
    return { code: "INVALID_MODEL_PLAN", message: error.message, details: error.details };
  }
  const message = error instanceof Error ? error.message : "绘图规划失败";
  return { code: "PLANNING_FAILED", message };
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
