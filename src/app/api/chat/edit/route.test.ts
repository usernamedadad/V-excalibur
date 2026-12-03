import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagramDocument } from "@/lib/diagram/ir/factory";
import { editDiagramSemantics } from "@/lib/server/aiService";
import { POST } from "./route";

vi.mock("@/lib/server/requestModelConfig", () => ({ assertLocalRequest: vi.fn(), resolveLlmConfig: vi.fn(() => ({})) }));
vi.mock("@/lib/server/rateLimit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));
vi.mock("@/lib/server/aiService", () => ({
  chatEdit: vi.fn(),
  editDiagramSemantics: vi.fn(),
}));

describe("POST /api/chat/edit semantic path", () => {
  beforeEach(() => vi.clearAllMocks());

  it("applies the model operations and returns the edited DiagramDocument", async () => {
    const document = createDiagramDocument({ id: "api-edit", kind: "flowchart" });
    document.semantic.nodes = [{ id: "draft", kind: "step", label: "草稿" }];
    vi.mocked(editDiagramSemantics).mockResolvedValue({
      operations: [{ op: "update-node", id: "draft", changes: { label: "已发布" } }],
      summary: "更新状态",
    });

    const response = await POST(request(document, "把草稿改为已发布"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.document.revision).toBe(1);
    expect(body.data.document.semantic.nodes[0]).toMatchObject({ id: "draft", label: "已发布" });
    expect(body.data.affectedIds).toContain("draft");
  });

  it("rejects the complete transaction when the model deletes a locked node", async () => {
    const document = createDiagramDocument({ id: "api-edit", kind: "flowchart" });
    document.semantic.nodes = [{ id: "locked", kind: "step", label: "保留" }];
    document.constraints.locks = [{ elementId: "locked", position: true }];
    vi.mocked(editDiagramSemantics).mockResolvedValue({ operations: [{ op: "remove-node", id: "locked" }] });

    const response = await POST(request(document, "删除它"));

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ success: false, message: "锁定元素不能由 AI 删除：locked" });
  });

  it("rejects model edits outside the selected semantic scope", async () => {
    const document = createDiagramDocument({ id: "api-scope", kind: "flowchart" });
    document.semantic.nodes = [
      { id: "selected", kind: "step", label: "选中" },
      { id: "outside", kind: "step", label: "未选中" },
    ];
    vi.mocked(editDiagramSemantics).mockResolvedValue({
      operations: [{ op: "update-node", id: "outside", changes: { label: "越界修改" } }],
    });
    const scoped = new Request("http://localhost/api/chat/edit", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diagram_document: document, instruction: "修改选区", semantic_scope_ids: ["selected"] }),
    });

    const response = await POST(scoped);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ success: false, message: "语义操作超出选区：outside" });
  });
});

function request(document: unknown, instruction: string): Request {
  return new Request("http://localhost/api/chat/edit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diagram_document: document, instruction }),
  });
}
