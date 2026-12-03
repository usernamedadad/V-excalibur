import { z } from 'zod';

export const MAX_CUSTOM_OUTPUT_TOKENS = 200_000;
export const optionalOutputTokens = z.number().int().min(1).max(MAX_CUSTOM_OUTPUT_TOKENS).optional();
