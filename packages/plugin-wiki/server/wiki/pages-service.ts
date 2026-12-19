import type { JsonRecord } from "@asmblyr-collaborative/contracts";
import {
  EndpointError,
  useSettings,
  type AsmblyrContext,
} from "@asmblyr-collaborative/kit";
import { extractPlainText } from "../../shared/markdown.ts";
import type {
  WikiPageBreadcrumb,
  WikiPageDetail,
  WikiPageStatus,
  WikiPageTreeNode,
  WikiRevisionSummary,
  WikiSearchHit,
} from "../../shared/types.ts";
import wikiSettings from "../settings.ts";
import {
  actorDisplayName,
  assertUuid,
  canEditSpace,
  canReadPage,
  canReadSpace,
  normalizePageStatus,
  normalizeSlug,
} from "./access.ts";
import { loadSpaceOrThrow, type RawSpaceRow } from "./spaces-service.ts";
import {
  asIsoString,
  isNotFoundError,
  listAllStorageRows,
  requireStorage,
} from "./storage-helpers.ts";

interface RawPageRow {
  id: string;
  space_id: string;
  parent_id: string | null;
  slug: string;
  title: string;
  status: string;
  position: number;
  content_md?: string;
  plain_text?: string;
  version: number;
  author_id: string | null;
  author_name: string | null;
  updated_by_id: string | null;
  updated_by_name: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawRevisionRow {
  id: string;
  page_id: string;
  space_id: string;
  version: number;
  title: string;
  status: string;
  content_md: string;
  summary: string;
  author_id: string | null;
  author_name: string | null;
  created_at: string | Date;
}

const TREE_FIELDS = [
  "id",
  "space_id",
  "parent_id",
  "slug",
  "title",
  "status",
  "position",
  "version",
  "author_id",
  "updated_by_name",
  "updated_at",
] as const;

function toTreeNode(row: RawPageRow): WikiPageTreeNode {
  return {
    id: row.id,
    spaceId: row.space_id,
    parentId: row.parent_id ?? null,
    slug: row.slug,
    title: row.title,
    status: normalizePageStatus(row.status),
    position: Number(row.position ?? 0),
    version: Number(row.version ?? 1),
    authorId: row.author_id ?? null,
    updatedByName: row.updated_by_name ?? null,
    updatedAt: asIsoString(row.updated_at),
  };
}

function readPageTitle(value: unknown): string {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > 200) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_TITLE",
      "Заголовок страницы должен быть длиной от 1 до 200 символов.",
    );
  }
  return title;
}

function validateContentLength(
  context: AsmblyrContext,
  contentMd: string,
): string {
  const options = useSettings(context, wikiSettings);
  if (contentMd.length > options.maxContentChars) {
    throw new EndpointError(
      400,
      "WIKI_CONTENT_TOO_LARGE",
      `Размер страницы превышает лимит (${options.maxContentChars} символов).`,
    );
  }
  return contentMd;
}

async function loadPageOrThrow(
  context: AsmblyrContext,
  pageId: string,
): Promise<RawPageRow> {
  const storage = requireStorage(context);
  const id = assertUuid(pageId, "pageId");
  try {
    const result = await storage.get("pages", id);
    return result.data as unknown as RawPageRow;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new EndpointError(
        404,
        "WIKI_PAGE_NOT_FOUND",
        "Страница не найдена.",
      );
    }
    throw error;
  }
}

async function allocateUniquePageSlug(
  context: AsmblyrContext,
  spaceId: string,
  desired: string,
  excludeId?: string,
): Promise<string> {
  const storage = requireStorage(context);
  const base = normalizeSlug(desired, "page");
  const rows = await listAllStorageRows<{ id: string; slug: string }>(
    storage,
    "pages",
    {
      fields: ["id", "slug"],
      filter: {
        logic: "and",
        children: [{ field: "space_id", op: "eq", value: spaceId }],
      },
    },
  );
  const taken = new Set(
    rows.filter((row) => row.id !== excludeId).map((row) => row.slug),
  );
  if (!taken.has(base)) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

async function recordRevision(
  context: AsmblyrContext,
  page: RawPageRow,
  summary: string,
): Promise<void> {
  const storage = requireStorage(context);
  const options = useSettings(context, wikiSettings);
  await storage.create("revisions", {
    page_id: page.id,
    space_id: page.space_id,
    version: Number(page.version),
    title: page.title,
    status: normalizePageStatus(page.status),
    content_md: page.content_md ?? "",
    summary: summary.trim().slice(0, 200),
    author_id: context.actor.kind === "user" ? context.actor.id : null,
    author_name: actorDisplayName(context.actor),
  });

  const allRevisions = await listAllStorageRows<{
    id: string;
    version: number;
  }>(storage, "revisions", {
    fields: ["id", "version"],
    filter: {
      logic: "and",
      children: [{ field: "page_id", op: "eq", value: page.id }],
    },
    sort: "version",
    direction: "desc",
    maxRows: options.maxRevisionsPerPage + 20,
  });
  if (allRevisions.length > options.maxRevisionsPerPage) {
    const obsolete = allRevisions.slice(options.maxRevisionsPerPage);
    for (const item of obsolete) {
      await storage.delete("revisions", item.id);
    }
  }
}

export async function getSpaceTree(
  context: AsmblyrContext,
  spaceId: string,
): Promise<WikiPageTreeNode[]> {
  const space = await loadSpaceOrThrow(context, spaceId);
  if (!canReadSpace(context.actor, space)) {
    throw new EndpointError(
      404,
      "WIKI_SPACE_NOT_FOUND",
      "Пространство не найдено.",
    );
  }
  const storage = requireStorage(context);
  const rows = await listAllStorageRows<RawPageRow>(storage, "pages", {
    fields: TREE_FIELDS,
    filter: {
      logic: "and",
      children: [{ field: "space_id", op: "eq", value: space.id }],
    },
    sort: "position",
    direction: "asc",
  });
  return rows
    .filter((row) => canReadPage(context.actor, space, row))
    .map(toTreeNode)
    .sort((left, right) => {
      if (left.position !== right.position) {
        return left.position - right.position;
      }
      return left.title.localeCompare(right.title, "ru");
    });
}

async function buildBreadcrumbs(
  context: AsmblyrContext,
  space: RawSpaceRow,
  page: RawPageRow,
): Promise<WikiPageBreadcrumb[]> {
  const storage = requireStorage(context);
  const rows = await listAllStorageRows<RawPageRow>(storage, "pages", {
    fields: ["id", "parent_id", "slug", "title", "status", "author_id"],
    filter: {
      logic: "and",
      children: [{ field: "space_id", op: "eq", value: space.id }],
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const chain: WikiPageBreadcrumb[] = [];
  const visited = new Set<string>([page.id]);
  let currentParent = page.parent_id;

  while (currentParent && !visited.has(currentParent)) {
    visited.add(currentParent);
    const parent = byId.get(currentParent);
    if (!parent) {
      break;
    }
    if (canReadPage(context.actor, space, parent)) {
      chain.unshift({
        id: parent.id,
        slug: parent.slug,
        title: parent.title,
      });
    }
    currentParent = parent.parent_id;
  }

  return chain;
}

export async function getPage(
  context: AsmblyrContext,
  pageId: string,
): Promise<WikiPageDetail> {
  const page = await loadPageOrThrow(context, pageId);
  const space = await loadSpaceOrThrow(context, page.space_id);
  if (!canReadPage(context.actor, space, page)) {
    throw new EndpointError(404, "WIKI_PAGE_NOT_FOUND", "Страница не найдена.");
  }
  const breadcrumbs = await buildBreadcrumbs(context, space, page);
  return {
    ...toTreeNode(page),
    contentMd: page.content_md ?? "",
    authorName: page.author_name ?? null,
    createdAt: asIsoString(page.created_at),
    canEdit: canEditSpace(context.actor, space),
    breadcrumbs,
  };
}

export async function createPage(
  context: AsmblyrContext,
  rawBody: unknown,
): Promise<WikiPageDetail> {
  const body =
    rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : {};
  const space = await loadSpaceOrThrow(context, String(body.spaceId ?? ""));
  if (!canEditSpace(context.actor, space)) {
    throw new EndpointError(
      403,
      "WIKI_FORBIDDEN",
      "Нет прав на создание страниц в этом пространстве.",
    );
  }

  const storage = requireStorage(context);
  let parentId: string | null = null;
  if (typeof body.parentId === "string" && body.parentId.trim()) {
    const parent = await loadPageOrThrow(context, body.parentId);
    if (parent.space_id !== space.id) {
      throw new EndpointError(
        400,
        "WIKI_INVALID_PARENT",
        "Родительская страница должна находиться в том же пространстве.",
      );
    }
    parentId = parent.id;
  }

  const title = readPageTitle(
    typeof body.title === "string" && body.title.trim()
      ? body.title
      : "Без названия",
  );
  const slug = await allocateUniquePageSlug(
    context,
    space.id,
    typeof body.slug === "string" && body.slug.trim() ? body.slug : title,
  );
  const contentMd = validateContentLength(
    context,
    typeof body.contentMd === "string" ? body.contentMd : "",
  );
  const status: WikiPageStatus = normalizePageStatus(body.status ?? "draft");
  const authorName = actorDisplayName(context.actor);
  const authorId = context.actor.kind === "user" ? context.actor.id : null;

  const created = await storage.create("pages", {
    space_id: space.id,
    parent_id: parentId,
    slug,
    title,
    status,
    position:
      typeof body.position === "number" && Number.isInteger(body.position)
        ? body.position
        : 0,
    content_md: contentMd,
    plain_text: extractPlainText(contentMd),
    version: 1,
    author_id: authorId,
    author_name: authorName,
    updated_by_id: authorId,
    updated_by_name: authorName,
  });
  const row = created.data as unknown as RawPageRow;
  await recordRevision(context, row, "Создание страницы");
  return getPage(context, row.id);
}

async function assertNoParentCycle(
  context: AsmblyrContext,
  page: RawPageRow,
  targetParentId: string,
): Promise<void> {
  if (targetParentId === page.id) {
    throw new EndpointError(
      400,
      "WIKI_PARENT_CYCLE",
      "Страница не может быть родителем самой себя.",
    );
  }
  const storage = requireStorage(context);
  const rows = await listAllStorageRows<{
    id: string;
    parent_id: string | null;
    space_id: string;
  }>(storage, "pages", {
    fields: ["id", "parent_id", "space_id"],
    filter: {
      logic: "and",
      children: [{ field: "space_id", op: "eq", value: page.space_id }],
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const target = byId.get(targetParentId);
  if (!target) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_PARENT",
      "Родительская страница не найдена в этом пространстве.",
    );
  }
  let cursor: string | null = target.parent_id;
  const seen = new Set<string>([target.id]);
  while (cursor) {
    if (cursor === page.id) {
      throw new EndpointError(
        400,
        "WIKI_PARENT_CYCLE",
        "Нельзя переместить страницу внутрь её собственного потомка.",
      );
    }
    if (seen.has(cursor)) {
      break;
    }
    seen.add(cursor);
    cursor = byId.get(cursor)?.parent_id ?? null;
  }
}

export async function updatePage(
  context: AsmblyrContext,
  pageId: string,
  rawBody: unknown,
): Promise<WikiPageDetail> {
  const existing = await loadPageOrThrow(context, pageId);
  const space = await loadSpaceOrThrow(context, existing.space_id);
  if (!canEditSpace(context.actor, space)) {
    throw new EndpointError(
      403,
      "WIKI_FORBIDDEN",
      "Нет прав на редактирование страниц в этом пространстве.",
    );
  }

  const body =
    rawBody && typeof rawBody === "object"
      ? (rawBody as Record<string, unknown>)
      : {};
  if (
    body.expectedVersion !== undefined &&
    Number(body.expectedVersion) !== Number(existing.version)
  ) {
    throw new EndpointError(
      409,
      "WIKI_PAGE_CONFLICT",
      `Страница уже была обновлена (текущая версия: v${existing.version}). Обновите страницу перед сохранением.`,
    );
  }

  const patch: JsonRecord = {};
  let contentChanged = false;

  if (body.title !== undefined) {
    const title = readPageTitle(body.title);
    if (title !== existing.title) {
      patch.title = title;
      contentChanged = true;
    }
  }
  if (body.slug !== undefined && typeof body.slug === "string") {
    const slug = await allocateUniquePageSlug(
      context,
      space.id,
      body.slug,
      existing.id,
    );
    if (slug !== existing.slug) {
      patch.slug = slug;
    }
  }
  if (body.status !== undefined) {
    const status = normalizePageStatus(body.status);
    if (status !== normalizePageStatus(existing.status)) {
      patch.status = status;
      contentChanged = true;
    }
  }
  if (body.contentMd !== undefined) {
    const contentMd = validateContentLength(
      context,
      typeof body.contentMd === "string" ? body.contentMd : "",
    );
    if (contentMd !== (existing.content_md ?? "")) {
      patch.content_md = contentMd;
      patch.plain_text = extractPlainText(contentMd);
      contentChanged = true;
    }
  }
  if (typeof body.position === "number" && Number.isInteger(body.position)) {
    patch.position = body.position;
  }
  if (body.parentId !== undefined) {
    if (body.parentId === null || body.parentId === "") {
      patch.parent_id = null;
    } else {
      const parentId = assertUuid(body.parentId, "parentId");
      await assertNoParentCycle(context, existing, parentId);
      patch.parent_id = parentId;
    }
  }

  if (Object.keys(patch).length === 0) {
    return getPage(context, existing.id);
  }

  const storage = requireStorage(context);
  if (contentChanged) {
    patch.version = Number(existing.version) + 1;
  }
  patch.updated_by_id = context.actor.kind === "user" ? context.actor.id : null;
  patch.updated_by_name = actorDisplayName(context.actor);

  const updated = await storage.update("pages", existing.id, patch);
  const nextRow = updated.data as unknown as RawPageRow;
  if (contentChanged) {
    const summary =
      typeof body.summary === "string" && body.summary.trim()
        ? body.summary.trim()
        : "Обновление страницы";
    await recordRevision(context, nextRow, summary);
  }
  return getPage(context, nextRow.id);
}

export async function deletePage(
  context: AsmblyrContext,
  pageId: string,
): Promise<void> {
  const existing = await loadPageOrThrow(context, pageId);
  const space = await loadSpaceOrThrow(context, existing.space_id);
  if (!canEditSpace(context.actor, space)) {
    throw new EndpointError(
      403,
      "WIKI_FORBIDDEN",
      "Нет прав на удаление страниц в этом пространстве.",
    );
  }
  const storage = requireStorage(context);

  const children = await listAllStorageRows<{ id: string }>(storage, "pages", {
    fields: ["id"],
    filter: {
      logic: "and",
      children: [{ field: "parent_id", op: "eq", value: existing.id }],
    },
  });
  for (const child of children) {
    await storage.update("pages", child.id, {
      parent_id: existing.parent_id ?? null,
    });
  }

  const revisions = await listAllStorageRows<{ id: string }>(
    storage,
    "revisions",
    {
      fields: ["id"],
      filter: {
        logic: "and",
        children: [{ field: "page_id", op: "eq", value: existing.id }],
      },
      maxRows: 500,
    },
  );
  for (const revision of revisions) {
    await storage.delete("revisions", revision.id);
  }

  await storage.delete("pages", existing.id);
}

export async function listRevisions(
  context: AsmblyrContext,
  pageId: string,
): Promise<WikiRevisionSummary[]> {
  const page = await loadPageOrThrow(context, pageId);
  const space = await loadSpaceOrThrow(context, page.space_id);
  if (!canReadPage(context.actor, space, page)) {
    throw new EndpointError(404, "WIKI_PAGE_NOT_FOUND", "Страница не найдена.");
  }
  const storage = requireStorage(context);
  const rows = await listAllStorageRows<RawRevisionRow>(storage, "revisions", {
    filter: {
      logic: "and",
      children: [{ field: "page_id", op: "eq", value: page.id }],
    },
    sort: "version",
    direction: "desc",
    maxRows: 200,
  });
  return rows.map((row) => ({
    id: row.id,
    pageId: row.page_id,
    version: Number(row.version),
    title: row.title,
    status: normalizePageStatus(row.status),
    contentMd: row.content_md ?? "",
    summary: row.summary ?? "",
    authorId: row.author_id ?? null,
    authorName: row.author_name ?? null,
    createdAt: asIsoString(row.created_at),
  }));
}

export async function restoreRevision(
  context: AsmblyrContext,
  pageId: string,
  revisionId: string,
): Promise<WikiPageDetail> {
  const page = await loadPageOrThrow(context, pageId);
  const space = await loadSpaceOrThrow(context, page.space_id);
  if (!canEditSpace(context.actor, space)) {
    throw new EndpointError(
      403,
      "WIKI_FORBIDDEN",
      "Нет прав на восстановление версий в этом пространстве.",
    );
  }
  const storage = requireStorage(context);
  const id = assertUuid(revisionId, "revisionId");
  let revision: RawRevisionRow;
  try {
    const found = await storage.get("revisions", id);
    revision = found.data as unknown as RawRevisionRow;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new EndpointError(
        404,
        "WIKI_REVISION_NOT_FOUND",
        "Ревизия не найдена.",
      );
    }
    throw error;
  }
  if (revision.page_id !== page.id) {
    throw new EndpointError(
      404,
      "WIKI_REVISION_NOT_FOUND",
      "Ревизия не принадлежит этой странице.",
    );
  }

  return updatePage(context, page.id, {
    title: revision.title,
    status: revision.status,
    contentMd: revision.content_md ?? "",
    summary: `Откат к версии v${revision.version}`,
  });
}

function makeSnippet(text: string, queryLower: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) {
    return "";
  }
  const index = clean.toLowerCase().indexOf(queryLower);
  if (index === -1) {
    return clean.slice(0, 140);
  }
  const start = Math.max(0, index - 50);
  const end = Math.min(clean.length, index + queryLower.length + 90);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

export async function searchPages(
  context: AsmblyrContext,
  params: { q: string; spaceId?: string; limit?: number },
): Promise<WikiSearchHit[]> {
  const query = params.q.trim();
  if (!query) {
    return [];
  }
  const queryLower = query.toLowerCase();
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const storage = requireStorage(context);

  let spaces: RawSpaceRow[];
  if (params.spaceId) {
    const space = await loadSpaceOrThrow(context, params.spaceId);
    if (!canReadSpace(context.actor, space)) {
      return [];
    }
    spaces = [space];
  } else {
    const all = await listAllStorageRows<RawSpaceRow>(storage, "spaces");
    spaces = all.filter((space) => canReadSpace(context.actor, space));
  }
  if (spaces.length === 0) {
    return [];
  }
  const spaceMap = new Map(spaces.map((space) => [space.id, space]));

  const scored: Array<{ score: number; hit: WikiSearchHit }> = [];
  for (const space of spaces) {
    const pages = await listAllStorageRows<RawPageRow>(storage, "pages", {
      fields: [
        "id",
        "space_id",
        "slug",
        "title",
        "status",
        "plain_text",
        "author_id",
        "updated_at",
      ],
      filter: {
        logic: "and",
        children: [{ field: "space_id", op: "eq", value: space.id }],
      },
      maxRows: 500,
    });
    for (const page of pages) {
      if (!canReadPage(context.actor, space, page)) {
        continue;
      }
      const titleLower = page.title.toLowerCase();
      const slugLower = page.slug.toLowerCase();
      const bodyText = page.plain_text ?? "";
      const bodyLower = bodyText.toLowerCase();

      let score = 0;
      if (titleLower === queryLower) {
        score = 100;
      } else if (titleLower.includes(queryLower)) {
        score = 60;
      } else if (slugLower.includes(queryLower)) {
        score = 40;
      } else if (bodyLower.includes(queryLower)) {
        score = 20;
      }
      if (score === 0) {
        continue;
      }
      const targetSpace = spaceMap.get(page.space_id)!;
      scored.push({
        score,
        hit: {
          pageId: page.id,
          spaceId: targetSpace.id,
          spaceSlug: targetSpace.slug,
          spaceTitle: targetSpace.title,
          slug: page.slug,
          title: page.title,
          status: normalizePageStatus(page.status),
          snippet: makeSnippet(bodyText || page.title, queryLower),
          updatedAt: asIsoString(page.updated_at),
        },
      });
    }
  }

  return scored
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return right.hit.updatedAt.localeCompare(left.hit.updatedAt);
    })
    .slice(0, limit)
    .map((entry) => entry.hit);
}
