import { architectureBrief, architectureHint } from './architectureBrief';
import { analyzeIntentRules } from "@/lib/diagram/planning/intentRules";
import type {DiagramKind} from '@/lib/diagram/ir/types';
import {materialScopeText} from '@/lib/excalidraw/library/materialScopeText';

type Mode = "generate" | "edit";

const common = `Plan the visual hierarchy silently. Choose the subject and reading order first. Use one accent for the main idea and lighter details. Keep matching subjects aligned, with common title baselines, illustration size and label placement. Prefer an exact requested mark or a consistent family of recognizable role symbols. Reserve space for text before adding art. Do not force every subject into a card. For explanations show the mechanism itself with nearby callouts. For scenes draw silhouettes, relative scale and spatial relationships. For comparisons align the same attributes. Before drawing, distinguish required subjects from required relationships. Include the important subjects; draw a connector only when it communicates a specific flow, dependency, message or parent-child relation. Preserve relationships and directions the user explicitly requests. Choose positions with room for those connectors, then draw them. Regions and backgrounds are optional; use them only for meaningful phases, ownership or boundaries. Keep any library icon legible and give it a clear role instead of placing a tiny decorative icon inside a crowded card.`;

const readingOrder = `Compose for two reads. At thumbnail size the reader should see one subject and follow the main action. At normal size they can inspect branches. Silently choose that action from the request BEFORE placing nodes. Lay its real endpoints along one uninterrupted row or column. Order siblings by the position of their far endpoint. Put a dependency beside its caller, a shared service between its consumers, not all support on a distant bottom shelf. Give a return a short parallel lane beside its outbound edge. Keep ordinary arrows straight, reserve bends for changes of direction. Use a short verb on ambiguous transfers, omit redundant captions; preserve specified details. Avoid framing every group. Use alignment and whitespace first. For multiple views use adjacent panels with matching anchors and independent local flows.
Unless the user specifies styling, set top-level emphasis on each shape/arrow instead of hand-picking colors or weights: "focus" for the focal subject and main path arrows only, "peer" for other core nodes, "support" for secondary dependencies and their links, "boundary" for a necessary background, "exception" only for an actual error path. Keep the title short (30–34px), names 18–22px, secondary notes 15–17px. No explanatory subtitle, decorative legend or repeated summary.
Use one component grammar per rank. For comparable services use the same width, height, and icon position. Never alternate framed cards with loose logos along one row. Reserve 110px between labeled neighbors, 52px for an unlabeled link. Use a single grouping cue per layer. When an edge would span several rows of services, reorder the services before adding bends. Keep the main track centered in the page with support on both sides. Group notes under their subject, clear of return lanes. Use one short noun as the primary label. Keep details in a smaller second line only when necessary.
Choose a visual vocabulary per peer set. For generic infrastructure prefer matching lib-system-symbols entries from availableLibraryItems (a coherent editable outline family) when present. Use these IDs only if actually returned. Reuse available matches directly without another lookup. Use one family of similarly sized recognizable silhouettes for named products (roughly 60px visible ink). Use platform marks only for that platform. A generic role must not imply an unrequested vendor. Prefer a simple consistent native symbol over a weak search match. Align icon centers and caption baselines. Never use color alone to distinguish meanings.`;

// Give the model a concrete choice, not an icon quota or another planning call.
export const peerCardGuidance = `For genuinely comparable cards in a group, use the same card width and internal text hierarchy. Put short names in titles; put qualifiers and explanations in the body, never force a long name onto one line. Choose one visual vocabulary per peer group: use existing exact matches directly, keep comparable icons on the same side, and reuse the same neutral symbol for the same role when appropriate. Do not pass a neutral symbol off as a brand logo. Use text-only for deliberate omissions or when no appropriate icon exists; never force a placeholder or lookup for uniformity.`;

const guidance = {
  architecture: `Architecture or network: first decide the viewpoint, intended reader, system boundary and abstraction level. A business capability map, application structure, deployment topology and runtime interaction answer different questions. Show the requested viewpoint; do not mix business responsibilities with machines as interchangeable peers. Identify the main system, its external actors, internal components and real ownership boundaries before choosing pictures. Containment and peer grouping express structure; calls, events and data access are distinct relations. A component/dataflow pipeline is also a valid architecture view when it matches the user's purpose. Choose layered, topology, pipeline or mixed composition from the request; none is the mandatory appearance of an architecture diagram. Place shared gateways and support near the components they serve, separate the main structure from secondary dependencies, and align comparable peers. Use cards, standalone subjects or mixed notation as helpful; do not automatically add uniform cards or an enclosing scope to every component. Preserve explicitly requested links; never invent a serial call chain between peers. Use a scope endpoint only when the relation really belongs to that scope. Do not add infrastructure just to fill space.`,
  process: `Process or data flow: keep steps and handoffs connected. Label decisions by the condition that determines each outcome. Preserve meaningful loops and parallel paths, joining only where the flow actually reunites.`,
  sequence: `Sequence: give each participant a lifeline. Order messages by time with clear senders, receivers and distinct returns. Show where conditions change the outcome. Keep states and notes separate from messages.`,
  hierarchy: `Hierarchy or mind map: show true parent-child branches. Siblings share a level or branch and do not become a chronological chain. Keep labels close to their own branch and leave space between neighboring subtrees.`,
  stages: `Journey or roadmap: arrange stages in time order. Put actions, touchpoints, feelings, opportunities or milestone details within their own stage; do not draw an arrow for every cell. Use connectors only for a requested transition or dependency.`,
  relations: `ER or class diagram: keep entities or classes as readable blocks. Draw only meaningful named relationships, inheritance or cardinality requested or essential to the subject. Leave a corridor between blocks so the relations and their labels remain readable.`,
  er: `ER or class diagram — ER view: model entities, attributes, primary/foreign keys and relationship cardinalities at one consistent level. Use table blocks for a requested logical schema; use Chen notation only for a requested conceptual view. Mark the ends of each relationship clearly, keep keys inside the correct entity and cardinalities outside. Do not invent missing mandatory fields or constraints as if supplied by the user.`,
  class: `Class diagram: use UML class compartments for class name, attributes and operations. Distinguish inheritance, realization, association, aggregation and composition; use only relationships supported by the request. Database foreign keys are not class inheritance. Keep multiplicity with its actual relation end.`,
  state: `State diagram: show states and event/condition-labelled transitions. Initial and final pseudostates are not business actions. Keep loops, alternative transitions and composite states explicit; do not replace a state machine with a chronological task list.`,
  gantt: `Gantt: establish the time scale and date range, then position each task by its start and finish. Duration is visible length on that common scale, not an arbitrary card width. Keep parallel tasks aligned to time, milestones distinct and requested dependencies intact. Do not fabricate dates when none were provided; label an illustrative schedule as illustrative.`,
  network: `Network topology: distinguish devices, subnets, trust boundaries and communication links. Containment expresses actual network membership, not execution order. Keep named products and interfaces exact; link actual endpoints and show directions only when meaningful or requested.`,
  swimlane: `Swimlane: put each activity in the lane of the participant responsible for it. Make handoffs easy to follow. Adjacent lanes can share a stage; give an action its own column or row only when its order needs to be distinct.`,
  bpmn: `BPMN process: use lanes for responsible actors, preserve handoffs and distinguish tasks, events and gateways. A gateway's alternative paths and a parallel split/join have different meanings. Keep the notation consistent with the user's requested level; do not turn every department into a sequential step.`,
} as const;

const familyByKind:Partial<Record<DiagramKind,keyof typeof guidance>>={
 architecture:'architecture',network:'network',flowchart:'process',activity:'process',swimlane:'swimlane',bpmn:'bpmn',
 'data-flow':'process','data-pipeline':'process',state:'state',sequence:'sequence',mindmap:'hierarchy',
 organization:'hierarchy',roadmap:'stages',er:'er',class:'class',
};

/** Select one applicable knowledge module. Transport and native shape syntax
 * stay in the common contract; free drawing keeps its own expression. */
export function nativeCompositionGuidance(prompt: string, mode: Mode): string {
  return compositionAdvice(prompt, mode).guidance;
}

export function compositionAdvice(prompt: string, mode: Mode) {
  const free = (guidance = '', hint = guidance) => ({freeform: true, guidance, hint});
  const structured = (guidance: string, hint = guidance) => ({freeform: false, guidance, hint});
  if (mode !== "generate") return structured("");
  prompt=materialScopeText(prompt);
  const intent = analyzeIntentRules(prompt);
  const journey = /(?:用户旅程|旅程图|journey\s*map)/i.test(prompt);
  const gantt=/(?:甘特图|gantt)/i.test(prompt);
  if (/wireframes?|界面原型|线框图/i.test(prompt)) return free('Draw the actual screens with consistent navigation.');
  if (/(?:信息图|图解海报|\binfographics?\b)/i.test(prompt)) return free();
  // The subject of a comparison may itself be a system or a process.
  // Only use a diagram convention when the user requests that reading.
  if (!intent.userSelectedKind && !journey && !gantt && /对比|比较|\b(?:compare|comparison|versus|vs)\b/i.test(prompt)) {
    return free('Before drawing, identify what the reader is comparing. Make corresponding details easy to find.');
  }
  if (/(?:数字逻辑|逻辑电路|逻辑门|半加器|全加器|logic gates?|half adder|full adder)/i.test(prompt)) {
    const logic = `Digital logic: trace every named signal to its own gate pins. Separate inputs stay electrically isolated. When a signal fans out, fork only its own wire. A crossing between distinct signals has no junction dot, and two distinct input pins must not share an endpoint. Place wire ends on the visible pin tips. Use wires without arrowheads.`;
    return structured(`${common}\n${logic}`, logic);
  }
  if(!intent.userSelectedKind&&!gantt&&/(?:界面|组件|终端|文件夹|文件结构|\bUI\b|terminal)/i.test(prompt))return free();
  const family = gantt?'gantt':journey ? "stages" : !intent.userSelectedKind && intent.confidence < 0.8 ? undefined:familyByKind[intent.kind];
  const peerCards = family === 'architecture' || family === 'network' ||
    /\barchitecture\s+overview\b|\u67b6\u6784(?:\u6982\u89c8|\u603b\u89c8)/i.test(prompt);
  if (!family && !peerCards) {
    const overview = architectureBrief(prompt);
    return overview ? structured(overview) : free('Before drawing, consider what the reader should see first.', '');
  }
  const modules = family ? [common, guidance[family]] : [common];
  if (family && ['architecture','network','process','state'].includes(family)) modules.push(readingOrder);
  if (peerCards) modules.push(peerCardGuidance);
  return structured(modules.join('\n'), family && family !== 'architecture' ? guidance[family] : architectureHint);
}
