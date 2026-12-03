import { z } from 'zod';

const timing = { duration: z.number().int().min(300).max(60000), delay: z.number().int().min(0).max(60000).optional(), loop: z.boolean().optional() };
export const motionEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('path'), pathId: z.string().min(1).max(120), particles: z.number().int().min(1).max(12).optional(), ...timing }).strict(),
  z.object({ type: z.literal('scale'), from: z.number().min(.25).max(3), to: z.number().min(.25).max(3), ...timing }).strict(),
  z.object({ type: z.literal('opacity'), from: z.number().min(0).max(1), to: z.number().min(0).max(1), ...timing }).strict(),
]);
export const motionEffectsSchema = z.array(motionEffectSchema).min(1).max(3)
  .refine(effects=>new Set(effects.map(effect=>effect.type)).size===effects.length,'每个对象每种动画只能声明一次');
export type MotionEffect = z.infer<typeof motionEffectSchema>;
export type MotionEffects = z.infer<typeof motionEffectsSchema>;
export type MotionTarget = { id:string; effects:MotionEffects };
