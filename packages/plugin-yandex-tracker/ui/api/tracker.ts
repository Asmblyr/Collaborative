import type { PluginSettingsSnapshot } from "@asmblyr-collaborative/contracts";
import type {
  RemoteTrackerQueue,
  TrackerConnectionTestResult,
} from "../../shared/types.ts";

export interface CollaborativePolicyOption {
  id: string;
  name: string;
}

async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const payload = (await response.json().catch(() => null)) as {
    data?: T;
    message?: string;
  } | null;
  if (!response.ok) {
    throw new Error(payload?.message || `Ошибка запроса (${response.status})`);
  }
  return (payload && "data" in payload ? payload.data : payload) as T;
}

export async function fetchTrackerSettings(): Promise<PluginSettingsSnapshot> {
  return apiJson<PluginSettingsSnapshot>("/api/settings/plugins/tracker");
}

export async function saveTrackerSettings(payload: {
  values: Record<string, string | number | boolean>;
  secrets?: Record<string, string | null>;
  revision: string | null;
}): Promise<PluginSettingsSnapshot> {
  return apiJson<PluginSettingsSnapshot>("/api/settings/plugins/tracker", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchCollaborativePolicies(): Promise<
  CollaborativePolicyOption[]
> {
  const list =
    await apiJson<Array<{ id: string; name: string }>>("/api/policies");
  return Array.isArray(list) ? list : [];
}

export async function runTrackerConnectionTest(): Promise<TrackerConnectionTestResult> {
  return apiJson<TrackerConnectionTestResult>(
    "/api/tracker/admin/test-connection",
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function fetchRemoteTrackerQueues(): Promise<
  RemoteTrackerQueue[]
> {
  const list = await apiJson<RemoteTrackerQueue[]>(
    "/api/tracker/admin/remote-queues",
  );
  return Array.isArray(list) ? list : [];
}
