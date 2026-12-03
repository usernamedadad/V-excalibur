import type { SceneElement } from './design';

/** Evidence is data: accept only an actual request quote naming a visible
 * endpoint and an interaction, never an arbitrary model assertion or layout slogan. */
export function requestedConnection(element: SceneElement, prompt: string, byId: Map<string, SceneElement>): boolean {
  const connection = element.connection as { start?: { id: string }; end?: { id: string }; evidence?: string } | undefined;
  const quote = connection?.evidence?.trim();
  if (!quote || quote.length < 6 || !prompt.includes(quote)
    || !/连接|相连|调用|读取|写入|读写|发送|通知|发布|消费|请求|connect|call|read|write|send|notify|publish|consume|[→↔]/i.test(quote)) return false;
  const start = connection?.start && byId.get(connection.start.id), end = connection?.end && byId.get(connection.end.id);
  if (!start || !end) return false;
  return [start, end].some(endpoint => {
    const label = endpoint.label as { text?: string } | undefined;
    const text = label?.text || String(endpoint.text || endpoint.name || '');
    const names = text.split(/[\n（）()|/]/).map(part => part.trim()).filter(part => part.length >= 2);
    return names.some(name => quote.toLowerCase().includes(name.toLowerCase()));
  });
}
