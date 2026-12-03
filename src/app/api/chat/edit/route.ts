import { z } from "zod";
import { chatEdit, editDiagramSemantics } from "@/lib/server/aiService";
import { applyDiagramDiff, DiagramDiffApplyError } from "@/lib/diagram/ir/applyDiff";
import { assertDiagramDiffScope, DiagramDiffScopeError } from "@/lib/diagram/ir/diff";
import { parseDiagramDocument } from "@/lib/diagram/ir/schema";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";

const bodySchema = z.object({
  graph_state: z.record(z.string(), z.unknown()).default({}),
  selection: z.array(z.record(z.string(), z.unknown())).max(500).optional(),
  instruction: z.string().trim().min(1).max(8_000),
  mode: z.string().max(80).optional(),
  diagram_document: z.unknown().optional(),
  semantic_scope_ids: z.array(z.string().min(1).max(120)).max(500).optional(),
});

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = checkRateLimit(`ai:edit:${getRequestIp(request)}`, 40, 60 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json({ success: false, message: "AI 请求过于频繁，请稍后重试" }, { status: 429 });
    }

    const parsed = bodySchema.safeParse(await readJsonBody(request, 2_000_000));
    if (!parsed.success) {
      return Response.json({ success: false, message: "编辑参数不正确" }, { status: 400 });
    }

    const { graph_state, selection, instruction, mode, diagram_document, semantic_scope_ids } = parsed.data;
    if (diagram_document) {
      const document = parseDiagramDocument(diagram_document);
      const diff = await editDiagramSemantics(
        document,
        instruction,
        resolveLlmConfig(request),
        request.signal,
      );
      if (semantic_scope_ids?.length) assertDiagramDiffScope(diff, semantic_scope_ids);
      const applied = applyDiagramDiff(document, diff);
      return Response.json({
        success: true,
        data: { ...applied, operations: diff.operations, summary: diff.summary },
        message: diff.summary || "语义编辑成功",
      });
    }
    const state = selection?.length ? { selection, graph_state } : graph_state;
    const result = await chatEdit(
      state,
      instruction,
      resolveLlmConfig(request),
      mode || "chat_incremental",
      request.signal,
    );

    if (result.success) return Response.json({ success: true, data: result.data, message: "编辑成功" });
    return Response.json({ success: false, message: result.message || "编辑失败" }, { status: 502 });
  } catch (error) {
    if (error instanceof DiagramDiffApplyError || error instanceof DiagramDiffScopeError) {
      const details = error instanceof DiagramDiffApplyError ? error.details : undefined;
      return Response.json({ success: false, message: error.message, details }, { status: 422 });
    }
    return requestErrorResponse(error) ||
      Response.json({ success: false, message: "编辑服务错误" }, { status: 500 });
  }
}
