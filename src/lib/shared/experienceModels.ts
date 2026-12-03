export type SharedModelOption = {
  id: string;
  label: string;
  supportsImage: boolean;
  supportsThinking?: boolean;
  isDefault: boolean;
  available: boolean;
};

export type SharedModelStatus = {
  enabled: boolean;
  available: boolean;
  remaining?: number;
  personalDailyLimit?: number;
  globalRemaining?: number;
  networkRemaining?: number;
  models: SharedModelOption[];
};
