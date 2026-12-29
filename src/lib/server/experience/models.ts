import { z } from 'zod';

export const DEFAULT_EXPERIENCE_MODEL = 'qwen3.8-flash';
// Beijing list prices; reserve reasoning plus the bounded visible response.
const reservedOutput = 262_144 + 16_000;
export const DEFAULT_EXPERIENCE_PRICING = {
  inputRate: .8, outputRate: 2.7,
  textCost: Math.ceil(131_072 * .8 + reservedOutput * 2.7),
  imageCost: Math.ceil(1_000_000 * .8 + reservedOutput * 2.7),
};
export const experienceModelId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,95}$/);

const extraModel = z.object({
  id: experienceModelId,
  label: z.string().trim().min(1).max(72),
  accountIds: z.array(z.string()).min(1).max(8),
  inputCnyPerMillion: z.number().positive().max(1_000),
  outputCnyPerMillion: z.number().positive().max(1_000),
  // Some providers bill reasoning separately from the visible answer limit.
  outputReserveTokens: z.number().int().min(16_000).max(1_000_000).default(16_000),
  imageReserveCny: z.number().positive().max(1_000).optional(),
}).strict();

export type ExperienceModel = {
  id: string; label: string; accountIds?: string[]; supportsThinking?: boolean; fixedThinking?: 'low';
  textCost: number; imageCost?: number; inputRate: number; outputRate: number;
};

const defaultModel: ExperienceModel = {
  id: DEFAULT_EXPERIENCE_MODEL, label: 'Qwen3.8-Flash',
  supportsThinking: true, fixedThinking: 'low',
  ...DEFAULT_EXPERIENCE_PRICING,
};

export function configuredExperienceModels(enabled: boolean, accountIds: readonly string[]): ExperienceModel[] {
  if (!enabled) return [defaultModel];
  const replacement = process.env.EXPERIENCE_MODELS;
  const raw = replacement || process.env.EXPERIENCE_EXTRA_MODELS;
  if (!raw) return [defaultModel];
  const extra = z.array(extraModel).min(replacement ? 1 : 0).max(7).parse(JSON.parse(raw));
  const initial = replacement ? [] : [defaultModel];
  const seen = new Set(initial.map(model => model.id));
  return [...initial, ...extra.map(model => {
    if (seen.has(model.id) || model.accountIds.some(id => !accountIds.includes(id))) {
      throw new Error('共享模型或账户配置无效');
    }
    seen.add(model.id);
    return {
      id: model.id, label: model.label, accountIds: model.accountIds,
      textCost: Math.ceil(131_072 * model.inputCnyPerMillion + model.outputReserveTokens * model.outputCnyPerMillion),
      imageCost: model.imageReserveCny ? Math.ceil(model.imageReserveCny * 1_000_000) : undefined,
      inputRate: model.inputCnyPerMillion, outputRate: model.outputCnyPerMillion,
    };
  })];
}

export function sharedModelForRequest(models: readonly ExperienceModel[], id: string | undefined, target: string) {
  const model = id ? models.find(item => item.id === id) : models[0];
  if (!model) return { error: '所选共享模型当前不可用，请在模型配置中重新选择。' } as const;
  if (target === 'image' && model.imageCost === undefined) {
    return { error: models.some(item=>item.imageCost!==undefined)
      ? '当前共享模型不支持图片输入，请在模型配置中选择支持图片的模型后重试。附件已保留。'
      : '当前内置模型不支持图片，请配置支持图片的自定义 API。附件已保留。' } as const;
  }
  return { model } as const;
}
