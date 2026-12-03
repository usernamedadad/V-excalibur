/** Decode only the complete prefix of a JSON string. Never expose raw escapes. */
export function partialJsonString(input: string): string {
  let text = "";
  for (let index = 0; index < input.length; index++) {
    if (text.length >= 1200) break;
    const char = input[index];
    if (char === '"') break;
    if (char !== "\\") { text += char; continue; }
    if (index + 1 >= input.length) break;
    const escape = input[++index];
    if (escape === "u") {
      const hex = input.slice(index + 1, index + 5);
      if (hex.length < 4 || !/^[\da-f]{4}$/i.test(hex)) break;
      text += String.fromCharCode(parseInt(hex, 16));
      index += 4;
    } else {
      const escapes: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (!(escape in escapes)) break;
      text += escapes[escape];
    }
  }
  // A split emoji must wait for its low surrogate, not flash a replacement glyph.
  return /[\uD800-\uDBFF]$/.test(text) ? text.slice(0, -1) : text;
}
