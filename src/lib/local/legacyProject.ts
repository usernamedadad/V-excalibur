import type { ProjectRecord } from "../shared/types";
export function isLegacyProject(project: ProjectRecord) {
  return project.lastMode === "drawio";
}
export function legacyProjectXml(project: ProjectRecord): string {
  const xml = project.diagramDocument?.projections.drawio?.xml;
  if (!xml) throw new Error("历史项目没有保存原文件；可通过工作区备份保留原始记录。");
  return xml;
}
