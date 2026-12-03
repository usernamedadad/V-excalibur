import type { DiagramDocument } from "../ir/types";
import type { LayoutRepairResult } from "../quality/repair";
import type { CompileProfile } from "./compileProfile";
import type { SerializableCompileOptions } from "./compileTypes";

export interface CompileWorkerRequest { document: DiagramDocument; options: SerializableCompileOptions }
export type CompileWorkerResponse =
  | { success: true; result: LayoutRepairResult; profile?: CompileProfile }
  | { success: false; message: string };
