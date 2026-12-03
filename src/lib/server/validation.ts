import { isIP } from "node:net";
import { z } from "zod";
import { DIAGRAM_KINDS } from "@/lib/diagram/ir/types";

const privateIpv4Patterns = [
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
];

const planningSourceSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  type: z.enum(["file", "link", "knowledge-pack", "search"]),
  name: z.string().trim().min(1).max(300),
  content: z.string().trim().min(1).max(50_000),
  url: z.string().trim().url().max(2_000).optional(),
}).strict().superRefine((source, context) => {
  if (source.type === "link" && !source.url) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["url"], message: "链接资料缺少 URL" });
  }
  if (source.url && !parseExternalHttpUrl(source.url)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["url"], message: "资料 URL 不受支持" });
  }
});

export const diagramPlanRequestSchema = z.object({
  projection: z.enum(["excalidraw"]).optional(),
  prompt: z.string().trim().min(1).max(50_000),
  direction: z.enum(["TD", "LR", "BT", "RL"]).optional(),
  preferredKind: z.enum(DIAGRAM_KINDS).optional(),
  detailLevel: z.enum(["overview", "standard", "detailed"]).optional(),
  sources: z.array(planningSourceSchema).max(12).optional(),
}).strict().superRefine((request, context) => {
  const totalChars = request.sources?.reduce((total, source) => total + source.content.length, 0) || 0;
  if (totalChars > 200_000) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["sources"], message: "参考资料总内容过大" });
  }
});

export function validateLlmBaseUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isLocalDevelopment =
      process.env.NODE_ENV !== "production" &&
      (hostname === "localhost" || hostname === "127.0.0.1");

    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== "https:" && !(isLocalDevelopment && url.protocol === "http:")) return null;
    if (
      hostname === "localhost" ||
      hostname === "0.0.0.0" ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith(".local") ||
      isPrivateNetworkAddress(hostname)
    ) {
      return isLocalDevelopment ? modelApiRoot(url) : null;
    }

    return modelApiRoot(url);
  } catch {
    return null;
  }
}

function modelApiRoot(url: URL): string {
  // Accept the full endpoint users copy from provider examples as well as its root.
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/(?:chat\/completions|messages)$/, "");
  return url.toString().replace(/\/$/, "");
}

export function parseExternalHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) return null;
    if (hostname === "0.0.0.0" || hostname === "::" || hostname === "::1") return null;
    if (privateIpv4Patterns.some((pattern) => pattern.test(hostname))) return null;
    if (isPrivateNetworkAddress(hostname.replace(/^\[|\]$/g, ""))) return null;
    return url;
  } catch {
    return null;
  }
}

export function isPrivateNetworkAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (isIP(normalized) === 4) {
    const [first, second] = normalized.split(".").map(Number);
    return first === 0 || first === 10 || first === 127 ||
      first === 169 && second === 254 ||
      first === 172 && second >= 16 && second <= 31 ||
      first === 192 && second === 168 ||
      first === 100 && second >= 64 && second <= 127 ||
      first >= 224 || first === 198 && (second === 18 || second === 19);
  }
  if (isIP(normalized) !== 6) return false;
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (isIP(mapped) === 4) return isPrivateNetworkAddress(mapped);
    const halves = mapped.split(':');
    if (halves.length === 2 && halves.every(part => /^[0-9a-f]{1,4}$/.test(part))) {
      const address = parseInt(halves[0], 16) * 65536 + parseInt(halves[1], 16);
      return isPrivateNetworkAddress([address >>> 24, (address >>> 16) & 255, (address >>> 8) & 255, address & 255].join('.'));
    }
    return true;
  }
  return normalized === "::1" || normalized === "::" ||
    normalized.startsWith("fc") || normalized.startsWith("fd") || /^fe[89a-f]/.test(normalized)
    || normalized.startsWith('ff') || normalized.startsWith('64:ff9b:') || normalized.startsWith('2002:');
}
