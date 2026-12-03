import { HANDWRITING_FONT } from './mermaidFonts';
import { MERMAID_COLORS } from './mermaidPalette';
export const MERMAID_APPEARANCES = ["studio", "soft", "sketch"] as const;
export type MermaidAppearance = typeof MERMAID_APPEARANCES[number];
export const MERMAID_APPEARANCE_KEY = "autoflow.mermaid.appearance";

export function parseMermaidAppearance(value: string | null): MermaidAppearance {
  if (value === 'default') return 'studio';
  if (value === 'color') return 'soft';
  return MERMAID_APPEARANCES.includes(value as MermaidAppearance) ? value as MermaidAppearance : "studio";
}

const PALETTES = {
  studio: { fill: "#eef3f8", stroke: "#8ca1b8", text: "#25364a", group: "#f6f8fb", accent: "#def0e8" },
  soft: { fill: "#dcecff", stroke: "#3974b6", text: "#25364a", group: "#f1f7ff", accent: "#d9f1e7" },
  sketch: { fill: "#eef4fa", stroke: "#637990", text: "#304459", group: "#f8fafc", accent: "#e7f2ec" },
} as const;

export function mermaidAppearanceConfig(appearance: MermaidAppearance) {
  const first = PALETTES[appearance];
  return {
    theme: "base" as const,
    look: appearance === "sketch" ? "handDrawn" as const : "neo" as const,
    handDrawnSeed: 7,
    fontFamily: appearance === 'sketch' ? HANDWRITING_FONT : '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
    fontSize: 16,
    themeCSS: ".nodeLabel,.cluster-label,.actor{font-weight:500}.edgeLabel{font-size:13px}.messageText{font-size:14px;font-weight:400}.actor-line{stroke-width:1px;stroke-dasharray:4 5}.note{stroke-width:1px}.cluster rect{rx:10;ry:10}",
    themeVariables: {
      fontFamily: appearance === 'sketch' ? HANDWRITING_FONT : '"Segoe UI", "Microsoft YaHei", sans-serif',
      background: "#ffffff", primaryColor: first.fill, primaryBorderColor: first.stroke,
      primaryTextColor: first.text, secondaryColor: first.accent, tertiaryColor: first.group,
      lineColor: "#64748b", textColor: first.text, edgeLabelBackground: "#ffffff",
      clusterBkg: first.group, clusterBorder: "#ccd5df", titleColor: first.text,
      actorBkg: first.fill, actorBorder: first.stroke, actorTextColor: first.text,
      signalColor: "#52677f", signalTextColor: first.text,
      noteBkgColor: "#fff6de", noteBorderColor: "#ddc997", noteTextColor: "#6b5837",
      labelBoxBkgColor: first.group, labelBoxBorderColor: first.stroke, labelTextColor: first.text,
      activationBkgColor: first.accent, activationBorderColor: first.stroke,
      taskBkgColor: first.fill, taskBorderColor: first.stroke, taskTextColor: first.text,
      activeTaskBkgColor: first.accent, activeTaskBorderColor: "#6e9a83", gridColor: "#e2e8f0",
      ...Object.fromEntries(Array.from({length:12}, (_, i) => [
        [`cScale${i}`, appearance === 'soft' ? MERMAID_COLORS[i%MERMAID_COLORS.length].fill : ['#eef3f8','#dde5ed','#ccd7e2','#b6c5d4'][i%4]],
        [`pie${i+1}`, appearance === 'soft' ? MERMAID_COLORS[i%MERMAID_COLORS.length].stroke : ['#b5c5d5','#dce3ec','#869db3','#edf1f5'][i%4]],
        [`git${i}`, appearance === 'soft' ? MERMAID_COLORS[i%MERMAID_COLORS.length].stroke : '#8ca1b8'],
      ]).flat()),
    },
  };
}

/** Same configuration for editor, project thumbnails and exports. Source semantics stay intact. */
export function mermaidDiagramConfig(appearance: MermaidAppearance) {
  return {
    ...mermaidAppearanceConfig(appearance), startOnLoad: false, securityLevel: "antiscript" as const,
    flowchart: { useMaxWidth: true, htmlLabels: true, curve: "linear", padding: 20, nodeSpacing: 40, rankSpacing: 50, diagramPadding: 16 },
    sequence: { useMaxWidth: true, wrap: true, width: 160, height: 56, actorMargin: 70, boxMargin: 12, boxTextMargin: 8, noteMargin: 12, messageMargin: 38, diagramMarginX: 24, diagramMarginY: 20 },
    class: { useMaxWidth: true }, er: { useMaxWidth: true }, state: { useMaxWidth: true },
    gantt: { useMaxWidth: true, fontSize: 14, sectionFontSize: 14, numberSectionStyles: 4, barHeight: 26, barGap: 10 },
    mindmap: { useMaxWidth: true, padding: 20 }, pie: { useMaxWidth: true },
  };
}
