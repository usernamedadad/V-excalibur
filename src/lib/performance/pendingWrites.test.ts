import { describe, expect, it, vi } from "vitest";
import { PendingWrites } from "./pendingWrites";

describe("duplicate in-flight saves", () => {
  it("shares adjacent identical saves but not changes, other projects or later writes", async () => {
    const queue = new PendingWrites<{ data: number[] }>();
    const send = vi.fn(async () => ({ data: [1] }));
    const [a, b] = await Promise.all([queue.run("p", "a", send), queue.run("p", "a", send)]);
    expect(send).toHaveBeenCalledTimes(1);
    a.data.push(2); expect(b.data).toEqual([1]);
    await Promise.all([queue.run("p", "a", send), queue.run("p", "b", send), queue.run("p", "a", send), queue.run("other", "a", send)]);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("retries failed requests and keeps keepalive distinct from ordinary writes", async () => {
    const queue = new PendingWrites<string>();
    await expect(queue.run("p", "body,false", async () => { throw Error("offline"); })).rejects.toThrow("offline");
    const send = vi.fn(async () => "ok");
    await Promise.all([queue.run("p", "body,false", send), queue.run("p", "body,true", send)]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
