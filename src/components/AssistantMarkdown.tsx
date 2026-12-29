"use client";

import { marked, type Token, type Tokens } from "marked";
import React, { type ReactNode } from "react";

function safeHref(href: string | null | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(href, "https://example.invalid");
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return href;
    }
  } catch { /* Reject malformed or unsafe schemes like javascript: */ }
  return undefined;
}

function renderInline(tokens: readonly Token[] | undefined, prefix: string): ReactNode[] {
  if (!tokens?.length) return [];
  return tokens.map((token, index) => {
    const key = `${prefix}-${index}`;
    switch (token.type) {
      case "strong":
        return <strong key={key} className="font-semibold">{renderInline((token as Tokens.Strong).tokens, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline((token as Tokens.Em).tokens, key)}</em>;
      case "del":
        return <del key={key}>{renderInline((token as Tokens.Del).tokens, key)}</del>;
      case "codespan":
        return <code key={key} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.88em] dark:bg-white/10">{(token as Tokens.Codespan).text}</code>;
      case "br":
        return <br key={key} />;
      case "link": {
        const link = token as Tokens.Link;
        const href = safeHref(link.href);
        const children = link.tokens?.length ? renderInline(link.tokens, key) : link.text;
        return href
          ? <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:opacity-80">{children}</a>
          : <span key={key}>{children}</span>;
      }
      case "escape":
        return <span key={key}>{(token as Tokens.Escape).text}</span>;
      case "text": {
        const text = token as Tokens.Text;
        return text.tokens?.length
          ? <span key={key}>{renderInline(text.tokens, key)}</span>
          : <span key={key}>{text.text}</span>;
      }
      default:
        return <span key={key}>{"raw" in token ? String(token.raw) : ""}</span>;
    }
  });
}

function renderBlocks(tokens: readonly Token[], prefix: string): ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${prefix}-${index}`;
    switch (token.type) {
      case "space":
        return null;
      case "heading": {
        const heading = token as Tokens.Heading;
        const size = heading.depth <= 2 ? "text-[13.5px] font-semibold" : "text-[13px] font-semibold";
        return <p key={key} className={`${size} mt-1.5 first:mt-0`}>{renderInline(heading.tokens, key)}</p>;
      }
      case "paragraph":
        return <p key={key} className="whitespace-pre-wrap">{renderInline((token as Tokens.Paragraph).tokens, key)}</p>;
      case "text": {
        const text = token as Tokens.Text;
        return <p key={key} className="whitespace-pre-wrap">{text.tokens?.length ? renderInline(text.tokens, key) : text.text}</p>;
      }
      case "list": {
        const list = token as Tokens.List;
        const Tag = list.ordered ? "ol" : "ul";
        return (
          <Tag key={key} className={`${list.ordered ? "list-decimal" : "list-disc"} space-y-1 pl-4`}>
            {list.items.map((item, itemIndex) => (
              <li key={`${key}-${itemIndex}`} className="leading-relaxed">
                {renderBlocks(item.tokens, `${key}-${itemIndex}`)}
              </li>
            ))}
          </Tag>
        );
      }
      case "blockquote":
        return (
          <blockquote key={key} className="border-l-2 border-slate-300 pl-2.5 text-slate-600 dark:border-slate-600 dark:text-slate-300">
            {renderBlocks((token as Tokens.Blockquote).tokens, key)}
          </blockquote>
        );
      case "code":
        return (
          <pre key={key} className="overflow-x-auto rounded-md bg-black/5 p-2 font-mono text-xs leading-5 dark:bg-white/10">
            <code>{(token as Tokens.Code).text}</code>
          </pre>
        );
      case "hr":
        return <hr key={key} className="my-1.5 border-slate-200 dark:border-slate-700" />;
      default:
        return <p key={key} className="whitespace-pre-wrap">{"raw" in token ? String(token.raw) : ""}</p>;
    }
  });
}

/** Render assistant chat replies using safe React nodes only (no raw HTML injection). */
export default function AssistantMarkdown({ text }: { text: string }) {
  const hasMarkdown = /(?:^|\n)\s*(?:#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)|[*_`[\]]/.test(text);
  if (!hasMarkdown) {
    return <p className="assistant-reply-copy whitespace-pre-wrap">{text}</p>;
  }
  const tokens = marked.lexer(text, { gfm: true, breaks: true });
  return <div className="assistant-reply-copy space-y-1.5">{renderBlocks(tokens, "md")}</div>;
}
