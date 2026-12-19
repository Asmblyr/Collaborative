import {
  EndpointError,
  useSettings,
  type AsmblyrContext,
} from "@asmblyr-collaborative/kit";
import type { ItemFilterGroup } from "@asmblyr-collaborative/contracts";
import type { WikiBlockQueryResponse } from "../../shared/types.ts";
import wikiSettings from "../settings.ts";

const COLLECTION_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/;
const FIELD_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/;

function assertAllowedCollection(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name || !COLLECTION_NAME_RE.test(name)) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_COLLECTION",
      "Укажите корректное техническое имя коллекции.",
    );
  }
  const lower = name.toLowerCase();
  if (lower.startsWith("asmblyr_") || lower.startsWith("plugin_")) {
    throw new EndpointError(
      403,
      "WIKI_COLLECTION_FORBIDDEN",
      "Системные и служебные коллекции плагинов недоступны в блоках Вики.",
    );
  }
  return name;
}

function readOptionalFilter(raw: unknown): ItemFilterGroup | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_FILTER",
      "Фильтр блока должен быть объектом условия.",
    );
  }
  return raw as ItemFilterGroup;
}

function readFieldsList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const valid = raw
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => FIELD_NAME_RE.test(entry));
  if (valid.length === 0) {
    return undefined;
  }
  return [...new Set(valid)].slice(0, 20);
}

function rethrowBlockError(error: unknown): never {
  if (error instanceof EndpointError) {
    throw error;
  }
  const status =
    error && typeof error === "object"
      ? ((error as { statusCode?: number; status?: number }).statusCode ??
        (error as { status?: number }).status)
      : undefined;
  if (status === 403) {
    throw new EndpointError(
      403,
      "WIKI_BLOCK_FORBIDDEN",
      "Недостаточно прав для чтения этой коллекции или указанных полей.",
    );
  }
  if (status === 404) {
    throw new EndpointError(
      404,
      "WIKI_BLOCK_NOT_FOUND",
      "Коллекция не найдена или недоступна.",
    );
  }
  if (status === 400) {
    throw new EndpointError(
      400,
      "WIKI_BLOCK_BAD_QUERY",
      "Некорректные параметры фильтра, сортировки или полей блока.",
    );
  }
  throw error;
}

export async function queryWikiBlock(
  context: AsmblyrContext,
  rawBody: unknown,
): Promise<WikiBlockQueryResponse> {
  const body =
    rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : {};
  const kind = body.kind;
  const config =
    body.config && typeof body.config === "object"
      ? (body.config as Record<string, unknown>)
      : {};

  if (kind !== "table" && kind !== "kpi") {
    throw new EndpointError(
      400,
      "WIKI_INVALID_BLOCK",
      "Поддерживаются только блоки table и kpi.",
    );
  }

  const collection = assertAllowedCollection(config.collection);
  const filter = readOptionalFilter(config.filter);
  const options = useSettings(context, wikiSettings);

  try {
    if (kind === "kpi") {
      const result = await context.items.list(collection, {
        limit: 1,
        ...(filter ? { filter } : {}),
      });
      return {
        kind: "kpi",
        collection,
        total: result.page.total,
      };
    }

    const requestedLimit =
      typeof config.limit === "number" && Number.isFinite(config.limit)
        ? Math.trunc(config.limit)
        : 20;
    const limit = Math.min(options.maxBlockRows, Math.max(1, requestedLimit));
    const fields = readFieldsList(config.fields);
    const sort =
      typeof config.sort === "string" && FIELD_NAME_RE.test(config.sort.trim())
        ? config.sort.trim()
        : undefined;
    const direction = config.direction === "asc" ? "asc" : "desc";

    const result = await context.items.list(collection, {
      limit,
      ...(fields ? { fields } : {}),
      ...(sort ? { sort, direction } : {}),
      ...(filter ? { filter } : {}),
    });

    const rows = result.data as Record<string, unknown>[];
    const resolvedFields =
      fields ?? (rows.length > 0 ? Object.keys(rows[0]).slice(0, 8) : []);

    return {
      kind: "table",
      collection,
      total: result.page.total,
      rows,
      labels: result.labels ?? {},
      fields: resolvedFields,
    };
  } catch (error) {
    rethrowBlockError(error);
  }
}
