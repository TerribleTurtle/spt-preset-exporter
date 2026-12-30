export declare const TARKOV_DEV_ITEMS_EN_URL: string;
export declare const TARKOV_DEV_ITEMS_URL: string;

export declare function buildItemNameMap(payload: unknown): {
  map: Record<string, string>;
  processed: number;
  skipped: number;
};

export declare function buildWeaponTemplateIds(payload: unknown): {
  ids: string[];
  processed: number;
  skipped: number;
};

export declare function syncItemNames(options?: {
  fetchImpl?: typeof fetch;
  outPath?: string;
  endpoint?: string;
}): Promise<{
  outPath: string;
  processed: number;
  skipped: number;
}>;

export declare function syncWeaponTemplates(options?: {
  fetchImpl?: typeof fetch;
  outPath?: string;
  endpoint?: string;
}): Promise<{
  outPath: string;
  processed: number;
  skipped: number;
}>;
