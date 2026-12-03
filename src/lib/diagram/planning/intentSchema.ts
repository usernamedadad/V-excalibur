import { z } from "zod";
import { DIAGRAM_KINDS } from "../ir/types";
import { compositionIntentSchema } from "../composition/intent";

export const intentAnalysisSchema = z.object({
  composition: compositionIntentSchema.optional(),
  kind: z.enum(DIAGRAM_KINDS),
  direction: z.enum(["TD", "LR", "BT", "RL"]),
  detailLevel: z.enum(["overview", "standard", "detailed"]),
  confidence: z.number().min(0).max(1),
  userSelectedKind: z.boolean(),
  userSelectedDirection: z.boolean().optional(),
  reasons: z.array(z.string().min(1).max(300)).max(10),
}).strict();
