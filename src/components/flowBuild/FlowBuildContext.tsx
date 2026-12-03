"use client";

import { createContext } from 'react';
import type { FlowBuildController } from '@/lib/flowBuild/controller';

export const FlowBuildContext = createContext<FlowBuildController | undefined>(undefined);
