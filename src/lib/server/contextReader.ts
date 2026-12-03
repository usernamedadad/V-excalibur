import { lookup } from "node:dns/promises";
import { isPrivateNetworkAddress, parseExternalHttpUrl } from "./validation";
import { createRequestLifetime } from "./requestLifetime";
import { awaitWithSignal, readBoundedBody } from "./boundedBody";
import { boundedReference, extractDocumentText } from './documentText';
import { extractPageText } from './pageText';
import { referenceDispatcher } from './referenceTransport';

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export class ContextInputError extends Error {}
export class ContextFetchError extends Error {}

export async function readReferenceFile(file: File, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  if (file.size > MAX_FILE_BYTES) throw new ContextInputError("参考文件不能超过 4MB");
  const extension = file.name.toLowerCase().split(".").pop() || "";
  if (extension === 'pdf' || extension === 'docx') {
    const lifetime = createRequestLifetime(signal, 30_000, '文档读取超时，请缩小文件后重试');
    try { return await extractDocumentText(Buffer.from(await awaitWithSignal(file.arrayBuffer(), lifetime.signal)), extension, lifetime.signal); }
    catch (error) {
      lifetime.signal.throwIfAborted();
      throw new ContextInputError(error instanceof Error && /PDF 没有|DOCX.*过大/.test(error.message)
        ? error.message : '文档无法读取，请确认文件格式、解除密码或改用文本资料');
    } finally { lifetime.dispose(); }
  }
  const supported = file.type.startsWith("text/") ||
    ["md", "markdown", "txt", "json", "csv", "yaml", "yml", "xml", "html", "htm", "js", "ts", "tsx", "jsx"].includes(extension);
  if (!supported) throw new ContextInputError("支持文本、DOCX 和文字 PDF，暂不支持 .doc 或扫描件");
  const bytes = await awaitWithSignal(file.arrayBuffer(), signal);
  return boundedReference(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
}

export async function readContextRequest(request: Request): Promise<FormData | unknown> {
  const multipart = (request.headers.get("content-type") || "").includes("multipart/form-data");
  const maxBytes = multipart ? MAX_FILE_BYTES + 64 * 1024 : 16 * 1024;
  if (Number(request.headers.get("content-length") || 0) > maxBytes) throw new Error("PAYLOAD_TOO_LARGE");
  const lifetime = createRequestLifetime(request.signal, 60_000, "参考资料上传超时，请重试");
  try {
    const bytes = await readBoundedBody(request.body, maxBytes, lifetime.signal);
    if (multipart) {
      try {
        return await awaitWithSignal(new Response(bytes, {
          headers: { "Content-Type": request.headers.get("content-type")! },
        }).formData(), lifetime.signal);
      } catch (error) {
        lifetime.signal.throwIfAborted();
        throw new ContextInputError(error instanceof TypeError ? "上传格式不正确" : "参考文件无法读取");
      }
    }
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new Error("INVALID_JSON"); }
  } finally {
    lifetime.dispose();
  }
}

export async function readReferenceUrl(value: string, signal: AbortSignal) {
  let url = parseExternalHttpUrl(value);
  if (!url) throw new ContextInputError("链接地址不受支持");
  const lifetime = createRequestLifetime(signal, 15_000, "网页读取超时，请稍后重试");
  let response: Response | undefined;
  try {
    for (let count = 0; count <= MAX_REDIRECTS; count += 1) {
      lifetime.signal.throwIfAborted();
      const addresses = await awaitWithSignal(lookup(url.hostname, { all: true }), lifetime.signal);
      if (addresses.some(({ address }) => isPrivateNetworkAddress(address))) throw new ContextInputError("链接地址不受支持");
      response = await fetch(url, {
        redirect: "manual", headers: { "User-Agent": "AutoFlow-ContextReader/1.0" }, signal: lifetime.signal,
        dispatcher: referenceDispatcher,
      } as RequestInit);
      lifetime.signal.throwIfAborted();
      if (response.status < 300 || response.status >= 400) break;
      await response.body?.cancel().catch(() => {});
      const location = response.headers.get("location");
      if (!location || count === MAX_REDIRECTS) throw new ContextInputError("网页重定向次数过多或地址无效");
      try { url = parseExternalHttpUrl(new URL(location, url).toString()); }
      catch { throw new ContextInputError("网页重定向地址不受支持"); }
      if (!url) throw new ContextInputError("网页重定向地址不受支持");
    }
    if (!response?.ok) throw new ContextFetchError(`网页读取失败（HTTP ${response?.status || 0}）`);
    if (Number(response.headers.get("content-length") || 0) > MAX_PAGE_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
    const bytes = await readBoundedBody(response.body, MAX_PAGE_BYTES, lifetime.signal);
    const type = response.headers.get('content-type') || '';
    if (type && !/text\/|application\/(json|xhtml\+xml)/i.test(type)) throw new ContextInputError('链接需为可公开读取的网页或文本，PDF 请下载后上传');
    const raw = new TextDecoder().decode(bytes);
    const html = /<\/?(?:html|body|p|h[1-6]|article|main|div|script)[\s>]/i.test(raw);
    const content = !html && /text\/plain|application\/json/i.test(type) ? boundedReference(raw) : extractPageText(raw);
    if (!content) throw new ContextInputError("网页中没有读取到可用文本");
    return { name: url!.hostname, url: url!.toString(), content };
  } catch (error) {
    if (lifetime.signal.aborted) throw lifetime.signal.reason;
    lifetime.abort();
    if (error instanceof Error && error.message === "PAYLOAD_TOO_LARGE") throw new ContextInputError("网页内容过大，无法读取");
    if (error instanceof ContextInputError || error instanceof ContextFetchError) throw error;
    throw new ContextFetchError("网页连接失败，请检查链接或稍后重试");
  } finally {
    lifetime.dispose();
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
  }
}
