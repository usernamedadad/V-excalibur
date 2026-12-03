"use client";

import type { FlowDirection } from "@/lib/shared/types";
import { EXCALIFONT_FAMILY, DEFAULT_BG_COLOR, DEFAULT_STROKE_COLOR, DEFAULT_TEXT_COLOR, DEFAULT_ARROW_COLOR } from "@/lib/constants";
import { loadSkeletonFonts } from "./loadSkeletonFonts";
import { preserveTreeRoutes } from "./preserveTreeRoutes";
import { mermaidDiagramBody, mermaidTitle, withMermaidTitle } from "../mermaidMetadata";

let _convertToExcalidrawElements2: any = null;
let _restoreElements2: any = null;
let _fontFamilies: Record<string, number> = {};

async function getSkeletonConverters() {
  if (!_convertToExcalidrawElements2 || !_restoreElements2) {
    const excalidrawModule = await import("@excalidraw/excalidraw");
    _convertToExcalidrawElements2 = excalidrawModule.convertToExcalidrawElements;
    _restoreElements2 = excalidrawModule.restoreElements;
    _fontFamilies = excalidrawModule.FONT_FAMILY;
  }
  return { convert: _convertToExcalidrawElements2, restore: _restoreElements2 };
}

export function centerElements(elements: any[]): any[] {
  if (!elements || elements.length === 0) return [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    if (!el) continue;

    if (el.type === "arrow" || el.type === "line") {
      if (el.points && el.points.length > 0) {
        for (const pt of el.points) {
          const absX = el.x + (Array.isArray(pt) ? pt[0] : pt.x || 0);
          const absY = el.y + (Array.isArray(pt) ? pt[1] : pt.y || 0);
          minX = Math.min(minX, absX);
          minY = Math.min(minY, absY);
          maxX = Math.max(maxX, absX);
          maxY = Math.max(maxY, absY);
        }
      }
    }
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + (el.width || 0));
    maxY = Math.max(maxY, el.y + (el.height || 0));
  }

  if (!isFinite(minX)) return elements;

  const offsetX = -minX + 100;
  const offsetY = -minY + 100;

  return elements.map((el) => ({
    ...el,
    x: el.x + offsetX,
    y: el.y + offsetY,
  }));
}

export function convertMermaidDirection(code: string, direction: FlowDirection): string {
  const title = mermaidTitle(code);
  if (title) return withMermaidTitle(convertMermaidDirection(mermaidDiagramBody(code), direction), title);
  const trimmed = code.trim();

  if (trimmed.startsWith("graph ")) {
    return trimmed.replace(/^graph\s+\w+/, `graph ${direction}`);
  } else if (trimmed.startsWith("flowchart ")) {
    return trimmed.replace(/^flowchart\s+\w+/, `flowchart ${direction}`);
  }
  return code;
}

/**
 * 修复 arrow/line 的 width/height 为 0 导致 Excalidraw 渲染异常的问题。
 * 前端侧兜底（与后端 fix_zero_dimensions 对齐），防止项目加载旧数据时命中该 bug。
 */
export function fixZeroDimensionElements(elements: any[]): any[] {
  if (!Array.isArray(elements)) return [];
  return elements.map((el) => {
    if (!el || typeof el !== "object") return el;
    if (el.type !== "arrow" && el.type !== "line") return el;
    const needsFix = el.width === 0 || el.height === 0;
    if (!needsFix) return el;
    return {
      ...el,
      width: el.width === 0 ? 1 : el.width,
      height: el.height === 0 ? 1 : el.height,
    };
  });
}

/**
 * Skeleton 防御性 sanitize（v3）。
 *
 * 背景：convertToExcalidrawElements 内部会对 label.text / text / type 等字段
 * 调用 .replace()、.trim()，一旦 AI 返回的 skeleton 中某个字段为 undefined 或
 * 非字符串，就会抛出 `Cannot read properties of undefined (reading 'replace')`。
 * 这里作一层兵开：
 *   - label.text 必为字符串
 *   - 独立 text 元素的 text 必为字符串
 *   - type 必存在且为有效值（无法识别则删除该元素）
 *   - arrow 的 start/end 必为对象且包含 id
 */
const VALID_SKELETON_TYPES = new Set([
  "rectangle", "ellipse", "diamond", "text", "arrow", "line", "image", "frame",
]);

export function sanitizeSkeletonForConvert(elements: any[]): any[] {
  if (!Array.isArray(elements)) return [];
  return elements.reduce<any[]>((acc, el) => {
    if (!el || typeof el !== "object") return acc;

    // 无效 type 直接跟除
    if (!el.type || !VALID_SKELETON_TYPES.has(el.type)) {
      console.warn("[AutoFlow-Converter] sanitize: drop element with invalid type", el?.type);
      return acc;
    }

    const clone: any = { ...el };

    // label.text 保护
    if (clone.label !== undefined && clone.label !== null) {
      if (typeof clone.label === "string") {
        clone.label = { text: clone.label };
      } else if (typeof clone.label === "object") {
        clone.label = {
          ...clone.label,
          text: typeof clone.label.text === "string" ? clone.label.text : String(clone.label.text ?? ""),
        };
      } else {
        delete clone.label;
      }
    }

    // 独立 text 元素的 text 字段保护
    if (clone.type === "text") {
      clone.text = typeof clone.text === "string" ? clone.text : String(clone.text ?? "");
    }

    // arrow 的 start/end 保护
    if (clone.type === "arrow") {
      if (clone.start && (typeof clone.start !== "object" || !clone.start.id)) {
        delete clone.start;
      }
      if (clone.end && (typeof clone.end !== "object" || !clone.end.id)) {
        delete clone.end;
      }
    }

    // 数字字段底底为 NaN 时托底
    for (const k of ["x", "y", "width", "height"]) {
      if (typeof clone[k] !== "number" || Number.isNaN(clone[k])) {
        clone[k] = 0;
      }
    }

    acc.push(clone);
    return acc;
  }, []);
}

/**
 * 检查数组是否已是完整的 Excalidraw 元素（带 versionNonce 等内部字段），
 * 若是则无需再走 convertToExcalidrawElements。
 */
function isFullExcalidrawElements(elements: any[]): boolean {
  if (!Array.isArray(elements) || elements.length === 0) return false;
  return elements.every((el) => el && typeof el === "object" && typeof el.versionNonce === "number");
}

/**
 * 为 Skeleton 元素填充缺失的默认样式属性。
 *
 * 与 applyExcalidrawStyle 不同，此函数**不覆盖** AI 已设置的颜色、尺寸等属性，
 * 只填补 fontFamily、roughness、strokeStyle 等通用属性。
 *
 * 核心原则：AI 生成的语义色（蓝色=流程节点、黄色=决策等）必须被保留。
 */
function applySkeletonDefaults(elements: any[]): any[] {
  if (!elements || elements.length === 0) return elements;
  return elements.map((el) => {
    if (!el) return el;
    const styled = { ...el };
    // 统一字体（仅填补缺省）
    if (styled.fontFamily === undefined || styled.fontFamily === null) {
      styled.fontFamily = EXCALIFONT_FAMILY;
    }

    if (styled.type === "text") {
      if (styled.roughness === undefined) styled.roughness = 0;
      if (!styled.strokeColor) styled.strokeColor = DEFAULT_TEXT_COLOR;
      return styled;
    }

    if (
      styled.type === "rectangle" ||
      styled.type === "ellipse" ||
      styled.type === "diamond"
    ) {
      if (styled.roughness === undefined) styled.roughness = 1;
      if (!styled.strokeStyle) styled.strokeStyle = "solid";
      if (!styled.strokeWidth) styled.strokeWidth = 2;
      if (!styled.opacity) styled.opacity = 100;
      if (!styled.fillStyle) styled.fillStyle = "solid";
      if (styled.roundness === undefined) styled.roundness = { type: 3 };
      // 仅在 AI 未设置时填充默认颜色（保留 AI 语义色）
      if (!styled.backgroundColor) styled.backgroundColor = DEFAULT_BG_COLOR;
      if (!styled.strokeColor) styled.strokeColor = DEFAULT_STROKE_COLOR;
      if (styled.label) {
        styled.label = {
          ...styled.label,
          fontFamily: styled.label.fontFamily ?? EXCALIFONT_FAMILY,
          strokeColor: styled.label.strokeColor ?? DEFAULT_TEXT_COLOR,
        };
      }
      return styled;
    }

    if (styled.type === "arrow" || styled.type === "line") {
      if (styled.roughness === undefined) styled.roughness = 1;
      if (!styled.strokeStyle) styled.strokeStyle = "solid";
      if (!styled.strokeWidth) styled.strokeWidth = 2;
      if (!styled.strokeColor) styled.strokeColor = DEFAULT_ARROW_COLOR;
      if (styled.type === "arrow" && styled.roundness === undefined) {
        styled.roundness = { type: 2 };
      }
      if (styled.label) {
        styled.label = {
          ...styled.label,
          fontFamily: styled.label.fontFamily ?? EXCALIFONT_FAMILY,
        };
      }
      return styled;
    }

    return styled;
  });
}

/**
 * 将 AI 生成的 Excalidraw Skeleton JSON 数组转换为可编辑的 Excalidraw 元素。
 *
 * 流程：fixZero → convertToExcalidrawElements → restoreElements({ repairBindings: true })
 * → applySkeletonDefaults（保留 AI 语义色，仅填补缺省样式）。
 */
export async function applySkeletonToExcalidraw(skeletonElements: any[]): Promise<{
  elements: any[];
}> {
  if (!Array.isArray(skeletonElements) || skeletonElements.length === 0) {
    throw new Error("Skeleton 元素数组为空");
  }

  const { convert, restore } = await getSkeletonConverters();

  // v3 防御：先 sanitize 再修正尺寸
  const sanitized = sanitizeSkeletonForConvert(skeletonElements);
  const fixed = fixZeroDimensionElements(sanitized);
  console.log("[AutoFlow-Converter] Skeleton input types:", fixed.map((e: any) => e?.type));

  let restored: any[];
  try {
    if (isFullExcalidrawElements(fixed)) {
      restored = restore(fixed, null, { repairBindings: true });
    } else {
      await loadSkeletonFonts(fixed, _fontFamilies);
      const converted = convert(fixed, { regenerateIds: false });
      console.log("[AutoFlow-Converter] convertToExcalidrawElements output types:", converted.map((e: any) => e?.type));
      restored = restore(converted, null, { repairBindings: true });
    }
  } catch (err: any) {
    console.error("[AutoFlow-Converter] applySkeletonToExcalidraw failed:", err);
    throw new Error(`Skeleton \u8f6c\u6362\u5931\u8d25: ${err?.message || "unknown"}`);
  }

  if (!restored || restored.length === 0) {
    throw new Error("Skeleton \u8f6c\u6362\u540e\u5143\u7d20\u4e3a\u7a7a");
  }

  console.log("[AutoFlow-Converter] restoreElements output:", restored.length, "elements");

  // 使用 applySkeletonDefaults 而非 applyExcalidrawStyle，确保 AI 语义色被保留
  const styled = applySkeletonDefaults(restored);

  return { elements: preserveTreeRoutes(styled, fixed) };
}
