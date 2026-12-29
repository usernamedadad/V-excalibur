import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import AssistantMarkdown from "./AssistantMarkdown";

it("renders common assistant Markdown formatting with semantic React elements", () => {
  const html = renderToStaticMarkup(createElement(AssistantMarkdown, {
    text: "## 架构要点\n- **网关层**：统一鉴权\n- 使用 `Redis` 缓存，参考 [文档](https://example.com/docs)",
  }));
  expect(html).toContain("<strong");
  expect(html).toContain("<ul");
  expect(html).toContain("<code");
  expect(html).toContain('href="https://example.com/docs"');
  expect(html).toContain('rel="noopener noreferrer"');
});

it("blocks unsafe link schemes and escapes raw HTML instead of injecting scripts", () => {
  const html = renderToStaticMarkup(createElement(AssistantMarkdown, {
    text: "点击 [危险链接](javascript:alert(1)) <script>alert(2)</script><img src=x onerror=alert(3)>",
  }));
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;script&gt;");
});
