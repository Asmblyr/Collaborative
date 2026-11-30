import { EndpointError } from "@asmblyr-collaborative/kit";
import type {
  RemoteTrackerQueue,
  TrackerAuthMode,
  TrackerOrgType,
} from "../../shared/types.ts";
import { buildTrackerAuthHeaders } from "../auth/yc-iam.ts";

const TRACKER_API_BASE = "https://api.tracker.yandex.net/v2";
const USER_CACHE_TTL_MS = 15 * 60 * 1000;

export interface RawTrackerUserRef {
  id?: string;
  uid?: string | number;
  login?: string;
  email?: string;
  display?: string;
}

export interface RawTrackerIssue {
  id?: string;
  key?: string;
  summary?: string;
  description?: string;
  queue?: { key?: string; display?: string };
  status?: { key?: string; display?: string };
  priority?: { key?: string; display?: string };
  type?: { key?: string; display?: string };
  assignee?: RawTrackerUserRef;
  createdBy?: RawTrackerUserRef;
  followers?: RawTrackerUserRef[];
  tags?: string[];
  access?: RawTrackerUserRef[];
  createdAt?: string;
  updatedAt?: string;
}

export interface RawTrackerLink {
  id?: string;
  type?: { id?: string; inward?: string; outward?: string };
  direction?: string;
  object?: {
    id?: string;
    key?: string;
    display?: string;
    summary?: string;
  };
}

export interface TrackerUserIdentity {
  id: string | null;
  login: string | null;
  email: string;
  display: string | null;
}

interface CachedUserLookup {
  user: TrackerUserIdentity | null;
  expiresAt: number;
}

const userLookupCache = new Map<string, CachedUserLookup>();
let testFetchOverride: typeof fetch | null = null;

/** Test-only transport hook for deterministic offline unit & integration tests. */
export function setTrackerFetchForTests(impl: typeof fetch | null): void {
  testFetchOverride = impl;
  userLookupCache.clear();
}

export function clearTrackerUserCache(): void {
  userLookupCache.clear();
}

export interface TrackerClientConfig {
  orgType: TrackerOrgType;
  orgId: string;
  authMode: TrackerAuthMode;
  credential: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export class YandexTrackerClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: TrackerClientConfig) {
    this.fetchImpl = config.fetchImpl ?? testFetchOverride ?? fetch;
  }

  private async requestJson<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers = await buildTrackerAuthHeaders({
      orgType: this.config.orgType,
      orgId: this.config.orgId,
      authMode: this.config.authMode,
      credential: this.config.credential,
      fetchImpl: this.fetchImpl,
      signal: this.config.signal,
    });
    const url = `${TRACKER_API_BASE}${path}`;
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const signal = this.config.signal
        ? AbortSignal.any([this.config.signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000);
      try {
        const response = await this.fetchImpl(url, {
          method,
          redirect: "error",
          signal,
          headers: {
            ...headers,
            Accept: "application/json",
            ...(body !== undefined
              ? { "Content-Type": "application/json" }
              : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (
          (response.status === 429 || response.status >= 500) &&
          attempt === 0
        ) {
          await response.body?.cancel().catch(() => undefined);
          continue;
        }

        if (response.status === 404) {
          await response.body?.cancel().catch(() => undefined);
          throw new EndpointError(
            404,
            "TRACKER_NOT_FOUND",
            "Запрошенный ресурс не найден в Яндекс Трекере",
          );
        }

        if (response.status === 401 || response.status === 403) {
          await response.body?.cancel().catch(() => undefined);
          throw new EndpointError(
            502,
            "TRACKER_AUTH_FAILED",
            "Яндекс Трекер отклонил авторизацию сервисного ключа",
          );
        }

        if (response.status === 409) {
          await response.body?.cancel().catch(() => undefined);
          throw new EndpointError(
            409,
            "TRACKER_CONFLICT",
            "Задача с таким ключом идемпотентности уже существует в Яндекс Трекере",
          );
        }

        if (!response.ok) {
          await response.body?.cancel().catch(() => undefined);
          throw new EndpointError(
            response.status === 400 || response.status === 422 ? 400 : 502,
            "TRACKER_API_ERROR",
            `Ошибка API Яндекс Трекера (HTTP ${response.status})`,
          );
        }

        const text = await response.text();
        if (text.length > 2_000_000) {
          throw new EndpointError(
            502,
            "TRACKER_RESPONSE_TOO_LARGE",
            "Ответ Яндекс Трекера превышает допустимый размер",
          );
        }
        const data = (text ? JSON.parse(text) : null) as T;
        return { status: response.status, data, headers: response.headers };
      } catch (error) {
        if (error instanceof EndpointError) {
          throw error;
        }
        lastError = error;
        if (attempt === 0) {
          continue;
        }
      }
    }

    throw new EndpointError(
      502,
      "TRACKER_NETWORK_ERROR",
      lastError instanceof Error
        ? "Не удалось выполнить запрос к API Яндекс Трекера"
        : "Сетевая ошибка Яндекс Трекера",
    );
  }

  async myself(): Promise<{ display: string | null; login: string | null }> {
    const { data } = await this.requestJson<RawTrackerUserRef>(
      "GET",
      "/myself",
    );
    return {
      display: typeof data?.display === "string" ? data.display : null,
      login: typeof data?.login === "string" ? data.login : null,
    };
  }

  async listQueues(): Promise<RemoteTrackerQueue[]> {
    const queues: RemoteTrackerQueue[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const { data } = await this.requestJson<
        Array<{
          key?: string;
          name?: string;
          description?: string;
          defaultType?: { key?: string; display?: string };
          defaultPriority?: { key?: string; display?: string };
        }>
      >("GET", `/queues?perPage=100&page=${page}`);
      if (!Array.isArray(data) || !data.length) {
        break;
      }
      for (const entry of data) {
        if (typeof entry?.key === "string" && entry.key.trim()) {
          queues.push({
            key: entry.key.trim().toUpperCase(),
            name:
              typeof entry.name === "string" && entry.name.trim()
                ? entry.name.trim()
                : entry.key.trim().toUpperCase(),
            description:
              typeof entry.description === "string" && entry.description.trim()
                ? entry.description.trim().slice(0, 300)
                : null,
            defaultType: entry.defaultType?.key ?? null,
            defaultPriority: entry.defaultPriority?.key ?? null,
          });
        }
      }
      if (data.length < 100) {
        break;
      }
    }
    return queues.sort((a, b) => a.key.localeCompare(b.key, "en"));
  }

  async findUserByEmail(email: string): Promise<TrackerUserIdentity | null> {
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    const cacheKey = `${this.config.orgType}:${this.config.orgId}:${normalized}`;
    const cached = userLookupCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.user;
    }

    let matched: TrackerUserIdentity | null = null;
    for (let page = 1; page <= 10; page += 1) {
      const { data } = await this.requestJson<RawTrackerUserRef[]>(
        "GET",
        `/users?perPage=100&page=${page}`,
      );
      if (!Array.isArray(data) || !data.length) {
        break;
      }
      for (const user of data) {
        const candidateEmail =
          typeof user?.email === "string"
            ? user.email.trim().toLowerCase()
            : "";
        if (candidateEmail === normalized) {
          matched = {
            id:
              user.uid !== undefined
                ? String(user.uid)
                : typeof user.id === "string"
                  ? user.id
                  : null,
            login: typeof user.login === "string" ? user.login : null,
            email: normalized,
            display: typeof user.display === "string" ? user.display : null,
          };
          break;
        }
      }
      if (matched || data.length < 100) {
        break;
      }
    }

    userLookupCache.set(cacheKey, {
      user: matched,
      expiresAt: Date.now() + USER_CACHE_TTL_MS,
    });
    return matched;
  }

  async searchIssues(
    body: Record<string, unknown>,
    page: number,
    perPage: number,
  ): Promise<{ issues: RawTrackerIssue[]; totalPages: number | null }> {
    const query = new URLSearchParams({
      page: String(page),
      perPage: String(perPage),
    });
    const { data, headers } = await this.requestJson<RawTrackerIssue[]>(
      "POST",
      `/issues/_search?${query}`,
      body,
    );
    const totalPagesHeader = headers.get("x-total-pages");
    const totalPages = totalPagesHeader ? Number(totalPagesHeader) : null;
    return {
      issues: Array.isArray(data) ? data : [],
      totalPages:
        totalPages !== null && Number.isFinite(totalPages) ? totalPages : null,
    };
  }

  async getIssue(key: string): Promise<RawTrackerIssue> {
    const { data } = await this.requestJson<RawTrackerIssue>(
      "GET",
      `/issues/${encodeURIComponent(key)}`,
    );
    return data;
  }

  async getIssueLinks(key: string): Promise<RawTrackerLink[]> {
    try {
      const { data } = await this.requestJson<RawTrackerLink[]>(
        "GET",
        `/issues/${encodeURIComponent(key)}/links`,
      );
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  async createIssue(body: Record<string, unknown>): Promise<RawTrackerIssue> {
    const { data } = await this.requestJson<RawTrackerIssue>(
      "POST",
      "/issues",
      body,
    );
    return data;
  }
}
