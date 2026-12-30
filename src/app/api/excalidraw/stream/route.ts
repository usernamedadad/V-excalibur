import {MAX_DESIGN_LIBRARY_ITEMS} from '@/lib/excalidraw/library/limits';
import { NativeProviderInterruption } from '@/lib/server/nativeLibrarySceneStream';
import { streamNativeScene } from '@/lib/server/nativeSceneGeneration';
import { libraryDesignCatalog,libraryCatalog } from "@/lib/excalidraw/library/catalog";
import { designLibraryItemSchema } from "@/lib/excalidraw/library/metadata";
import { z } from "zod";
import { resolveLlmConfig, assertLocalRequest } from "@/lib/server/requestModelConfig";
import { readJsonBody, requestErrorResponse } from "@/lib/server/request";
import { checkRateLimit, getRequestIp } from "@/lib/server/rateLimit";
import { type NativeEvent, type NativeTiming } from "@/lib/excalidraw/native/protocol";
import { isExperienceModelRequest } from '@/lib/server/experience/modelPolicy';
import { referenceMaterialCandidates, usableLibraryTemplate } from '@/lib/excalidraw/library/referenceMaterials';
import {needsSubjectPlanning} from '@/lib/excalidraw/library/subjectPlanning';
import {nativeCompositionDocumentSchema} from '@/lib/excalidraw/composition/document';
import {nativeFailure,nativeFailureMessage} from '@/lib/excalidraw/native/failure';

const schema = z.object({
  projectId: z.string().min(1).max(120), runId: z.string().min(1).max(120),
  prompt: z.string().min(1).max(60_000), mode: z.enum(["generate", "edit"]),
  intentPrompt: z.string().min(1).max(60_000).optional(),
  detailLevel: z.enum(["overview", "standard", "detailed"]).optional(),
  reasoningEffort: z.enum(["default", "none", "on", "low"]).default("default"),
  baseRevision: z.string().max(250_000),
  elements: z.array(z.record(z.string(), z.unknown())).max(2000).default([]),
  selectedIds: z.array(z.string().max(120)).max(2000).default([]),
  replySupported: z.boolean().optional(),
  conversation: z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(2000)})).max(6).optional(),
  libraryItemIds: z.array(z.string().max(120)).max(MAX_DESIGN_LIBRARY_ITEMS).optional(),
  availableLibraryItems: z.array(designLibraryItemSchema).max(MAX_DESIGN_LIBRARY_ITEMS).optional(),
  libraryCatalogue:z.boolean().optional(),
  materialContract:z.enum(['subjects','composition']).optional(),
  nativeComposition:nativeCompositionDocumentSchema.nullable().optional(),
}).strict();
export const maxDuration = 1800;

// A supplied list (even an empty one) reflects the user's enabled libraries.
function resolveDrawingLibrary(input: z.infer<typeof schema>) {
  if (input.availableLibraryItems) return input.availableLibraryItems;
  if (input.libraryItemIds) return libraryDesignCatalog(input.libraryItemIds);
  const prompt = input.intentPrompt ?? input.prompt;
  if (input.mode === 'generate') {
    if (input.materialContract && needsSubjectPlanning(prompt)) return libraryDesignCatalog();
    if (input.libraryCatalogue && !input.materialContract && !input.elements.length) {
      return libraryDesignCatalog().filter(item => usableLibraryTemplate(item, prompt));
    }
  }
  // Archived assets remain available for explicit requests and existing instances.
  const retained = input.elements.flatMap(element => {
    const data = element.customData as { autoFlowLibrary?: { libraryItemId?: unknown } } | undefined;
    return typeof data?.autoFlowLibrary?.libraryItemId === 'string' ? [data.autoFlowLibrary.libraryItemId] : [];
  });
  return referenceMaterialCandidates(libraryDesignCatalog(libraryCatalog.items.map(item => item.id)), prompt, {}, retained);
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const rate = isExperienceModelRequest() ? {allowed:true} : checkRateLimit(`ai:native:${getRequestIp(request)}`, 30, 3600_000);
    if (!rate.allowed) return Response.json({ message: "AI 请求过于频繁" }, { status: 429 });
    const parsed = schema.safeParse(await readJsonBody(request, 4_000_000));
    if (!parsed.success) return Response.json({ message: "原生生成请求格式不正确" }, { status: 400 });
    const input = parsed.data;
    const libraryItems = resolveDrawingLibrary(input);
    if(new Set(libraryItems.map(item=>item.libraryItemId)).size!==libraryItems.length) return Response.json({message:"素材清单包含重复 ID"},{status:400});
    const config = resolveLlmConfig(request);
    const cancel = new AbortController();
    const abort = () => cancel.abort();
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) abort();
    const timing: NativeTiming = { requestedAt: Date.now() };
    let cancelled = false;
    let pulse:ReturnType<typeof setInterval>|undefined;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();
        pulse=setInterval(()=>{if(!cancelled&&!cancel.signal.aborted)controller.enqueue(encoder.encode(': waiting\n\n'));},15000);
        const send = (event: NativeEvent) => {
          if (!cancelled && !cancel.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        };
        try {
          send({ type: "started", runId: input.runId, requestedAt: timing.requestedAt });
          await streamNativeScene(input, config, libraryItems, cancel.signal, timing, send);
        } catch (error) {
          // Provider HTTP bodies can contain reflected credentials or request data.
          const message = error instanceof Error ? error.message : "生成失败，原图未更改";
          const safeMessage = message.startsWith("HTTP ") ? `${message.split(":")[0]}：模型服务请求失败`
            : message.replaceAll(config.apiKey, "[redacted]");
          const detail=nativeFailure(error);
          const diagnostic=detail?JSON.parse(JSON.stringify(detail).replaceAll(config.apiKey,'[redacted]')):undefined;
          const rawStatus = error && typeof error === 'object' && 'status' in error ? (error as { status?: unknown }).status : undefined;
          const status = typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599 ? rawStatus : undefined;
          send({ type: "error", message: nativeFailureMessage(diagnostic) || safeMessage,
            ...(status ? { status } : {}),
            ...(error instanceof NativeProviderInterruption?{termination:error.termination}:{}),...(diagnostic?{diagnostic}:{}) });
          cancel.abort(); // A rejected scene must not leave provider generation running.
        } finally {
          clearInterval(pulse);
          request.signal.removeEventListener("abort", abort);
          if (!cancelled) controller.close();
        }
      },
      cancel() { cancelled = true;clearInterval(pulse); cancel.abort(); request.signal.removeEventListener("abort", abort); },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
  } catch (error) {
    return requestErrorResponse(error) || Response.json({ message: "原生生成服务暂不可用" }, { status: 500 });
  }
}
