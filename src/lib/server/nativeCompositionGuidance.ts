import { analyzeIntentRules } from "@/lib/diagram/planning/intentRules";
import type {DiagramKind} from '@/lib/diagram/ir/types';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';

type Mode = "generate" | "edit";

const common = `Before drawing, distinguish required subjects from required relationships. Include the important subjects; draw a connector only when it communicates a specific flow, dependency, message or parent-child relation. Preserve relationships and directions the user explicitly requests. Choose positions with room for those connectors, then draw them. Regions and backgrounds are optional; use them only for meaningful phases, ownership or boundaries. Keep any library icon legible and give it a clear role instead of placing a tiny decorative icon inside a crowded card.`;

const guidance = {
  architecture: `Architecture or network: first decide the viewpoint, intended reader, system boundary and abstraction level. A business capability map, application structure, deployment topology and runtime interaction answer different questions. Show the requested viewpoint; do not mix business responsibilities with machines as interchangeable peers. Identify the main system, its external actors, internal components and real ownership boundaries before choosing pictures. Containment and peer grouping express structure; calls, events and data access are distinct relations. A component/dataflow pipeline is also a valid architecture view when it matches the user's purpose. Choose layered, topology, pipeline or mixed composition from the request; none is the mandatory appearance of an architecture diagram. Place shared gateways and support near the components they serve, separate the main structure from secondary dependencies, and align comparable peers. Use cards, standalone subjects or mixed notation as helpful; do not automatically add uniform cards or an enclosing scope to every component. Preserve explicitly requested links; never invent a serial call chain between peers. Use a scope endpoint only when the relation really belongs to that scope. Do not add infrastructure just to fill space.`,
  process: `Process or data flow: keep the essential step order and handoffs connected, including requested decisions, loops and cross-phase transfers. Separate parallel streams visually and join them only where a real output is reused. Do not reduce a real process to disconnected cards.`,
  sequence: `Sequence: place participants on distinct lifelines and order messages by time. Keep each requested sender, receiver and acknowledgement clear; states and notes are annotations, not extra messages. Avoid crossing message paths by aligning the event rows.`,
  hierarchy: `Hierarchy or mind map: show true parent-child branches. Siblings share a level or branch and do not become a chronological chain. Keep labels close to their own branch and leave space between neighboring subtrees.`,
  stages: `Journey or roadmap: arrange stages in time order. Put actions, touchpoints, feelings, opportunities or milestone details within their own stage; do not draw an arrow for every cell. Use connectors only for a requested transition or dependency.`,
  relations: `ER or class diagram: keep entities or classes as readable blocks. Draw only meaningful named relationships, inheritance or cardinality requested or essential to the subject. Leave a corridor between blocks so the relations and their labels remain readable.`,
  er: `ER or class diagram — ER view: model entities, attributes, primary/foreign keys and relationship cardinalities at one consistent level. Use table blocks for a requested logical schema; use Chen notation only for a requested conceptual view. Mark the ends of each relationship clearly, keep keys inside the correct entity and cardinalities outside. Do not invent missing mandatory fields or constraints as if supplied by the user.`,
  class: `Class diagram: use UML class compartments for class name, attributes and operations. Distinguish inheritance, realization, association, aggregation and composition; use only relationships supported by the request. Database foreign keys are not class inheritance. Keep multiplicity with its actual relation end.`,
  state: `State diagram: show states and event/condition-labelled transitions. Initial and final pseudostates are not business actions. Keep loops, alternative transitions and composite states explicit; do not replace a state machine with a chronological task list.`,
  gantt: `Gantt: establish the time scale and date range, then position each task by its start and finish. Duration is visible length on that common scale, not an arbitrary card width. Keep parallel tasks aligned to time, milestones distinct and requested dependencies intact. Do not fabricate dates when none were provided; label an illustrative schedule as illustrative.`,
  network: `Network topology: distinguish devices, subnets, trust boundaries and communication links. Containment expresses actual network membership, not execution order. Keep named products and interfaces exact; link actual endpoints and show directions only when meaningful or requested.`,
  bpmn: `BPMN or swimlane process: use lanes for responsible actors, preserve handoffs and distinguish tasks, events and gateways. A gateway's alternative paths and a parallel split/join have different meanings. Keep the notation consistent with the user's requested level; do not turn every department into a sequential step.`,
} as const;

const familyByKind:Partial<Record<DiagramKind,keyof typeof guidance>>={
 architecture:'architecture',network:'network',flowchart:'process',activity:'process',swimlane:'bpmn',bpmn:'bpmn',
 'data-flow':'process','data-pipeline':'process',state:'state',sequence:'sequence',mindmap:'hierarchy',
 organization:'hierarchy',roadmap:'stages',er:'er',class:'class',
};

/** Select one applicable knowledge module. Transport and native shape syntax
 * stay in the common contract; free drawing keeps its own expression. */
export function nativeCompositionGuidance(prompt: string, mode: Mode): string {
  if (mode !== "generate") return "";
  prompt=materialScopeText(prompt);
  const intent = analyzeIntentRules(prompt);
  if (/(?:数字逻辑|逻辑电路|逻辑门|半加器|全加器|logic gates?|half adder|full adder)/i.test(prompt)) {
    return `${common}\nDigital logic: trace every named signal to its own gate pins. Separate inputs stay electrically isolated. When a signal fans out, fork only its own wire. A crossing between distinct signals has no junction dot, and two distinct input pins must not share an endpoint. Place wire ends on the visible pin tips. Use wires without arrowheads.`;
  }
  const journey = /(?:用户旅程|旅程图|journey\s*map)/i.test(prompt);
  const gantt=/(?:甘特图|gantt)/i.test(prompt);
  if(!intent.userSelectedKind&&!gantt&&/(?:界面|组件|终端|文件夹|文件结构|wireframe|\bUI\b|terminal)/i.test(prompt))return '';
  const family = gantt?'gantt':journey ? "stages" : !intent.userSelectedKind && intent.confidence < 0.8 ? undefined:familyByKind[intent.kind];
  return family ? `${common}\n${guidance[family]}` : common;
}
