import type { ItemFilterGroup } from "@asmblyr-collaborative/contracts";
import type { AsmblyrContext, PluginStorage } from "@asmblyr-collaborative/kit";
import { EndpointError } from "@asmblyr-collaborative/kit";

export function requireStorage(context: AsmblyrContext): PluginStorage {
  if (!context.storage) {
    throw new EndpointError(
      500,
      "WIKI_STORAGE_UNAVAILABLE",
      "Хранилище плагина Вики недоступно.",
    );
  }
  return context.storage;
}

export async function listAllStorageRows<Row extends object>(
  storage: PluginStorage,
  collection: string,
  options: {
    fields?: readonly string[];
    filter?: ItemFilterGroup;
    sort?: string;
    direction?: "asc" | "desc";
    maxRows?: number;
  } = {},
): Promise<Row[]> {
  const maxRows = options.maxRows ?? 2000;
  const rows: Row[] = [];
  let page = 1;
  const limit = 100;

  while (rows.length < maxRows) {
    const result = await storage.list(collection, {
      page,
      limit,
      ...(options.fields ? { fields: options.fields } : {}),
      ...(options.filter ? { filter: options.filter } : {}),
      ...(options.sort ? { sort: options.sort } : {}),
      ...(options.direction ? { direction: options.direction } : {}),
    });
    rows.push(...(result.data as Row[]));
    if (result.data.length < limit) {
      break;
    }
    const total = Number(result.page.total);
    if (Number.isFinite(total) && rows.length >= total) {
      break;
    }
    page += 1;
  }

  return rows.slice(0, maxRows);
}

export function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const status = error as { statusCode?: unknown; status?: unknown };
  return status.statusCode === 404 || status.status === 404;
}

export function asIsoString(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string" && value) {
    return value;
  }
  return new Date(0).toISOString();
}
