export interface PushStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ keys: Array<{ name: string }> }>;
}

export interface AssetBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  RDM_PUBLIC_API_KEY?: string;
  RDM_STAFF_API_KEY?: string;
  MOCK_MODE?: string;
  PUSHOVER_APP_TOKEN?: string;
  PUSHOVER_USER_KEY?: string;
  PUSHOVER_PRIORITY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  PUBLIC_BOARD_URL?: string;
  PUBLIC_DETAILS_URL?: string;
  STAFF_BOARD_URL?: string;
  STAFF_DETAILS_URL?: string;
  ASSETS?: AssetBinding;
  PUSH_KV?: PushStore;
}

export function isMockMode(env: Env): boolean {
  const flag = (env.MOCK_MODE ?? "").trim().toLowerCase();
  if (flag === "true" || flag === "1" || flag === "yes") return true;
  if (flag === "false" || flag === "0" || flag === "no") return !env.RDM_PUBLIC_API_KEY;
  return !env.RDM_PUBLIC_API_KEY;
}

export function staffEnabled(env: Env): boolean {
  return Boolean(env.RDM_STAFF_API_KEY) && !isMockMode(env);
}
