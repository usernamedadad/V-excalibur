import { createContext } from 'react';

/** Keep workspace actions in sync with attachment work inside the assistant. */
export const AssistantBusyContext = createContext<((busy: boolean) => void) | null>(null);
