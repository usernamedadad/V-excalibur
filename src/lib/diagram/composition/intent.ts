import { z } from "zod";

/** Relative organization only, never model-authored absolute geometry. */
export const compositionIntentSchema = z.object({
  family: z.literal("hub-spoke"),
  anchorId: z.string().min(1).max(120).optional(),
  source: z.enum(["user", "model"]),
}).strict();

export type CompositionIntent = z.infer<typeof compositionIntentSchema>;

/** Conservative, domain-independent extraction of an explicit spatial requirement. */
export function explicitCompositionIntent(prompt: string): CompositionIntent | undefined {
  const center = /(?:中心|中央|居中|center(?:ed)?|central)/i.test(prompt);
  const surrounding = /(?:周围|四周|环绕|放射|辐射|surround|around|radial|radiat)/i.test(prompt);
  const negate = /(?:不要|不采用|避免|without|not).{0,12}(?:中心|周围|四周|环绕|放射|辐射|radial)/i.test(prompt);
  return center && surrounding && !negate ? { family: "hub-spoke", source: "user" } : undefined;
}
