export const SAVED_API_KEY_MASK = "••••••••••••••••";

export function apiKeyFieldValue(apiKey: string, hasSavedKey: boolean, editing: boolean): string {
  return apiKey || (hasSavedKey && !editing ? SAVED_API_KEY_MASK : "");
}

/** The display mask and revealed saved key are never replacement credentials. */
export function apiKeyUpdate(apiKey: string, editing: boolean): { apiKey?: string } {
  const value = apiKey.trim();
  return editing && value && value !== SAVED_API_KEY_MASK ? { apiKey: value } : {};
}
