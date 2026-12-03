import type { GenerationFixture } from "./types";

/** Freeze before a run. Failures stay failures; aliases must denote the same concept. */
export const batch2Cases: GenerationFixture[] = [
  {
    id: "architecture-archive", kind: "architecture", locale: "en", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "Draw a small architecture for a museum image catalog. Include Portal, Catalog service, Image archive, and Compute host. Portal calls Catalog service to request images. Catalog service queries Image archive; the archive sends image data back to the service, which returns results to Portal. Catalog service is deployed on Compute host. Distinguish calls, returned data, and deployment; do not treat hosting as a runtime data path. Do not add vendors or extra services.",
    requiredConcepts: ["Portal", "Catalog service", "Image archive", "Compute host"],
    requiredRelations: [["Portal", "Catalog service"], ["Image archive", "Catalog service"], ["Catalog service", "Compute host"]], maxNodes: 8,
  },
  {
    id: "class-editor", kind: "class", locale: "en", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "Design a UML class diagram for an editable document application with Document, Element, a Command interface, MoveCommand implementing Command, and History. Include typed attributes and method signatures; show inheritance/implementation, ownership and dependencies accurately.",
    requiredConcepts: ["Document", "Element", "Command", "MoveCommand", "History"],
    requiredRelations: [["MoveCommand", "Command"]],
    maxNodes: 16,
  },
  {
    id: "er-library", kind: "er", locale: "zh", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "设计图书馆借阅系统的 ER 图，包含读者、图书、馆藏副本、借阅记录，标明主键、外键、字段类型和关系两端基数。一种图书可以有多个馆藏副本，一次借阅对应一个读者和一个副本。",
    requiredConcepts: ["读者", "图书", "副本", "借阅"], requiredRelations: [["读者", "借阅"], ["副本", "借阅"], ["图书", "副本"]],
    conceptAliases: { "读者": ["Reader", "Member"], "图书": ["Book"], "副本": ["Copy"], "借阅": ["Loan", "Borrowing"] }, maxNodes: 16,
  },
  {
    id: "sequence-checkout", kind: "sequence", locale: "zh", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "用时序图展示用户、订单服务、库存服务、支付服务完成一次正常结算：下单、库存预占、支付、确认订单和返回结果。包含订单服务校验订单的自调用，并明确同步调用和返回消息的发生顺序。",
    requiredConcepts: ["用户", "订单", "库存", "支付"], requiredRelations: [["用户", "订单"], ["订单", "库存"], ["订单", "支付"]], maxNodes: 10,
  },
  {
    id: "mindmap-exhibition", kind: "mindmap", locale: "zh", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "用思维导图规划一次博物馆主题展览，根主题为主题展览，包括策展、藏品、空间、观众服务四个一级分支，并为每个分支展开两个具体二级要点。",
    requiredConcepts: ["主题展览", "策展", "藏品", "空间", "观众服务"],
    requiredRelations: [["主题展览", "策展"], ["主题展览", "藏品"], ["主题展览", "空间"], ["主题展览", "观众服务"]], maxNodes: 25,
  },
  {
    id: "sequence-laboratory", kind: "sequence", locale: "en", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "Draw a sequence diagram with Technician, Analyzer, and Archive. Show these operations: submit sample, calibrate instrument, measure sample, store result, and return result. The Analyzer calibrates itself before measuring. Use synchronous calls and matching returns.",
    requiredConcepts: ["Technician", "Analyzer", "Archive"],
    requiredRelations: [["Technician", "Analyzer"], ["Analyzer", "Archive"]], maxNodes: 10,
  },
  {
    id: "network-campus", kind: "network", locale: "en", relationMaxHops: 1, conceptMatchMode: "labels",
    prompt: "Draw a logical campus network with Internet, Firewall, Core switch, a Staff subnet and a Guest subnet. Show staff workstations, guest wireless clients, a guest access point, and an internal Server. Keep trust zones clear without inventing IP addresses or vendors.",
    requiredConcepts: ["Internet", "Firewall", "Core", "Staff", "Guest", "Server"],
    requiredRelations: [["Internet", "Firewall"], ["Firewall", "Core"]], maxNodes: 20,
  },
  {
    id: "architecture-flood-warning", kind: "architecture", locale: "en", relationMaxHops: 1,
    conceptMatchMode: "labels",
    prompt: "Draw an editable river flood-warning architecture. Show these distinct components: Sensor station, Ingestion gateway, Stream processor, Forecast model, Alert service, Resident app, and Historical archive. Sensor station sends telemetry to Ingestion gateway; the gateway feeds Stream processor; the processor feeds Forecast model and writes Historical archive. Forecast model sends predictions to Alert service, which notifies Resident app. Keep arrows directional and do not invent vendors.",
    requiredConcepts: ["Sensor station", "Ingestion gateway", "Stream processor", "Forecast model",
      "Alert service", "Resident app", "Historical archive"],
    requiredRelations: [["Sensor station", "Ingestion gateway"], ["Ingestion gateway", "Stream processor"],
      ["Stream processor", "Forecast model"], ["Stream processor", "Historical archive"],
      ["Forecast model", "Alert service"], ["Alert service", "Resident app"]],
    maxNodes: 14,
  },
];
