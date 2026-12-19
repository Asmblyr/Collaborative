import type { JsonRecord } from "@asmblyr-collaborative/contracts";
import {
  EndpointError,
  type AsmblyrContext,
  type EndpointActor,
} from "@asmblyr-collaborative/kit";
import type {
  WikiSpaceSummary,
  WikiSpaceVisibility,
} from "../../shared/types.ts";
import {
  actorDisplayName,
  assertUuid,
  canEditSpace,
  canReadSpace,
  normalizePolicyIds,
  normalizeSlug,
  normalizeVisibility,
  requireSuperuser,
} from "./access.ts";
import {
  asIsoString,
  isNotFoundError,
  listAllStorageRows,
  requireStorage,
} from "./storage-helpers.ts";

export interface RawSpaceRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  visibility: string;
  read_policy_ids: unknown;
  edit_policy_ids: unknown;
  archived: boolean;
  created_by_id: string | null;
  created_by_name: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

const ALLOWED_ICON_RE = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;

export function toSpaceSummary(
  row: RawSpaceRow,
  actor: EndpointActor,
): WikiSpaceSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? "",
    icon: row.icon || "BookOpen",
    visibility: normalizeVisibility(row.visibility),
    readPolicyIds: normalizePolicyIds(row.read_policy_ids),
    editPolicyIds: normalizePolicyIds(row.edit_policy_ids),
    archived: Boolean(row.archived),
    canEdit: canEditSpace(actor, row),
    createdAt: asIsoString(row.created_at),
    updatedAt: asIsoString(row.updated_at),
  };
}

export async function loadSpaceOrThrow(
  context: AsmblyrContext,
  spaceId: string,
): Promise<RawSpaceRow> {
  const storage = requireStorage(context);
  const id = assertUuid(spaceId, "spaceId");
  try {
    const result = await storage.get("spaces", id);
    return result.data as unknown as RawSpaceRow;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new EndpointError(
        404,
        "WIKI_SPACE_NOT_FOUND",
        "Пространство не найдено.",
      );
    }
    throw error;
  }
}

export async function listSpaces(
  context: AsmblyrContext,
): Promise<{ spaces: WikiSpaceSummary[]; canCreateSpace: boolean }> {
  const storage = requireStorage(context);
  const rows = await listAllStorageRows<RawSpaceRow>(storage, "spaces", {
    sort: "title",
    direction: "asc",
  });
  const spaces = rows
    .filter((row) => canReadSpace(context.actor, row))
    .map((row) => toSpaceSummary(row, context.actor));
  return {
    spaces,
    canCreateSpace: Boolean(context.actor.superuser),
  };
}

function readTitle(value: unknown): string {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > 120) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_TITLE",
      "Название пространства должно быть длиной от 1 до 120 символов.",
    );
  }
  return title;
}

function readIcon(value: unknown): string {
  if (typeof value === "string" && ALLOWED_ICON_RE.test(value.trim())) {
    return value.trim();
  }
  return "BookOpen";
}

function readDescription(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim().slice(0, 500);
}

async function assertUniqueSpaceSlug(
  context: AsmblyrContext,
  slug: string,
  excludeId?: string,
): Promise<void> {
  const storage = requireStorage(context);
  const existing = await storage.list("spaces", {
    fields: ["id", "slug"],
    limit: 5,
    filter: {
      logic: "and",
      children: [{ field: "slug", op: "eq", value: slug }],
    },
  });
  const clash = (existing.data as Array<{ id: string }>).find(
    (row) => row.id !== excludeId,
  );
  if (clash) {
    throw new EndpointError(
      409,
      "WIKI_SPACE_SLUG_TAKEN",
      `Пространство со слагом «${slug}» уже существует.`,
    );
  }
}

export async function createSpace(
  context: AsmblyrContext,
  rawBody: unknown,
): Promise<WikiSpaceSummary> {
  requireSuperuser(context.actor);
  const storage = requireStorage(context);
  const body =
    rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : {};

  const title = readTitle(body.title);
  const slug = normalizeSlug(
    typeof body.slug === "string" && body.slug.trim() ? body.slug : title,
    "space",
  );
  await assertUniqueSpaceSlug(context, slug);

  const visibility: WikiSpaceVisibility = normalizeVisibility(body.visibility);
  const result = await storage.create("spaces", {
    slug,
    title,
    description: readDescription(body.description),
    icon: readIcon(body.icon),
    visibility,
    read_policy_ids: normalizePolicyIds(body.readPolicyIds),
    edit_policy_ids: normalizePolicyIds(body.editPolicyIds),
    archived: false,
    created_by_id: context.actor.kind === "user" ? context.actor.id : null,
    created_by_name: actorDisplayName(context.actor),
  });
  return toSpaceSummary(result.data as unknown as RawSpaceRow, context.actor);
}

export async function updateSpace(
  context: AsmblyrContext,
  spaceId: string,
  rawBody: unknown,
): Promise<WikiSpaceSummary> {
  requireSuperuser(context.actor);
  const storage = requireStorage(context);
  const existing = await loadSpaceOrThrow(context, spaceId);
  const body =
    rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : {};

  const patch: JsonRecord = {};
  if (body.title !== undefined) {
    patch.title = readTitle(body.title);
  }
  if (body.slug !== undefined) {
    const slug = normalizeSlug(
      typeof body.slug === "string" ? body.slug : existing.slug,
      existing.slug,
    );
    if (slug !== existing.slug) {
      await assertUniqueSpaceSlug(context, slug, existing.id);
    }
    patch.slug = slug;
  }
  if (body.description !== undefined) {
    patch.description = readDescription(body.description);
  }
  if (body.icon !== undefined) {
    patch.icon = readIcon(body.icon);
  }
  if (body.visibility !== undefined) {
    patch.visibility = normalizeVisibility(body.visibility);
  }
  if (body.readPolicyIds !== undefined) {
    patch.read_policy_ids = normalizePolicyIds(body.readPolicyIds);
  }
  if (body.editPolicyIds !== undefined) {
    patch.edit_policy_ids = normalizePolicyIds(body.editPolicyIds);
  }
  if (body.archived !== undefined) {
    patch.archived = Boolean(body.archived);
  }

  if (Object.keys(patch).length === 0) {
    return toSpaceSummary(existing, context.actor);
  }

  const updated = await storage.update("spaces", existing.id, patch);
  return toSpaceSummary(updated.data as unknown as RawSpaceRow, context.actor);
}

export async function deleteSpace(
  context: AsmblyrContext,
  spaceId: string,
): Promise<void> {
  requireSuperuser(context.actor);
  const storage = requireStorage(context);
  const existing = await loadSpaceOrThrow(context, spaceId);

  const pages = await storage.list("pages", {
    fields: ["id"],
    limit: 1,
    filter: {
      logic: "and",
      children: [{ field: "space_id", op: "eq", value: existing.id }],
    },
  });
  if (pages.data.length > 0) {
    throw new EndpointError(
      409,
      "WIKI_SPACE_NOT_EMPTY",
      "Нельзя удалить пространство, в котором есть страницы. Сначала удалите страницы или архивируйте пространство.",
    );
  }

  await storage.delete("spaces", existing.id);
}
