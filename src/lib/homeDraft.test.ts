import { expect, it } from "vitest";
import { validateHomeFile } from "./homeDraft";

it("allows bounded images and document references, rejecting unsupported or oversized input", () => {
  expect(() => validateHomeFile({ name: "notes.md", type: "", size: 1024 })).not.toThrow();
  expect(() => validateHomeFile({ name: "image.png", type: "image/png", size: 1024 })).not.toThrow();
  expect(() => validateHomeFile({ name: "file.pdf", type: "application/pdf", size: 1 })).not.toThrow();
  expect(() => validateHomeFile({ name: "file.doc", type: "application/msword", size: 1 })).toThrow("Supported");
  expect(() => validateHomeFile({ name: "image.png", type: "image/png", size: 1048577 })).not.toThrow();
  expect(() => validateHomeFile({ name: "image.png", type: "image/png", size: 4194305 })).toThrow("4 MB");
  expect(() => validateHomeFile({ name: "notes.md", type: "", size: 4194305 })).toThrow("4 MB");
});
