import { describe, expect, it } from "vitest";
import { pairedReturnIds } from "./pairedReturns";
import type { SemanticEdge } from "../ir/types";

const request: SemanticEdge = { id: "request", kind: "call", sourceId: "a", targetId: "b", directed: true };
const response: SemanticEdge = { id: "response", kind: "return", sourceId: "b", targetId: "a", directed: true,
  data: { responseTo: "request" } };

describe("explicit response precedence", () => {
  it("recognizes only reversed, explicit pairing without reading labels or names", () => {
    const input = [request, response];
    const before = structuredClone(input);
    expect([...pairedReturnIds(input)]).toEqual(["response"]);
    expect(input).toEqual(before);
    expect([...pairedReturnIds([request, { ...response, kind: "data", data: { relationRole: "return", responseTo: "request" } }])])
      .toEqual(["response"]);
  });

  it.each([
    { ...response, data: undefined },
    { ...response, sourceId: "a", targetId: "b" },
    { ...response, directed: false },
    { ...response, data: { responseTo: "absent" } },
    { ...response, data: { responseTo: "response" } },
    { ...response, kind: "feedback", data: { responseTo: "request", relationRole: "return" } },
    { ...response, data: { responseTo: "request", channelIntent: "feedback" } },
  ])("keeps ambiguous, unpaired or explicit feedback constraints: %j", edge => {
    expect(pairedReturnIds([request, edge]).size).toBe(0);
  });

  it("does not pair against another response or an undirected relation", () => {
    expect(pairedReturnIds([{ ...request, kind: "return" }, response]).size).toBe(0);
    expect(pairedReturnIds([{ ...request, directed: false }, response]).size).toBe(0);
  });

  it("does not weaken a request explicitly marked as feedback", () => {
    expect(pairedReturnIds([{ ...request, kind: "feedback" }, response]).size).toBe(0);
    expect(pairedReturnIds([{ ...request, data: { channelIntent: "feedback" } }, response]).size).toBe(0);
  });
});
