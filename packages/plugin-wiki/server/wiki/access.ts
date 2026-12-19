import { EndpointError, type EndpointActor } from "@asmblyr-collaborative/kit";
import type {
  WikiPageStatus,
  WikiSpaceVisibility,
} from "../../shared/types.ts";

export interface SpaceRecordLike {
  visibility: string;
  read_policy_ids: unknown;
  edit_policy_ids: unknown;
  archived: boolean;
}

export interface PageRecordLike {
  status: string;
  author_id: string | null;
}

const CYRILLIC_MAP: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "zh",
  з: "z",
  и: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) {
    throw new EndpointError(
      400,
      "WIKI_INVALID_ID",
      `Некорректный ID: ${field}`,
    );
  }
  return value.trim();
}

export function normalizePolicyIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed && trimmed.length <= 128) {
        unique.add(trimmed);
      }
    }
    if (unique.size >= 100) {
      break;
    }
  }
  return [...unique];
}

export function normalizeVisibility(value: unknown): WikiSpaceVisibility {
  return value === "restricted" ? "restricted" : "authenticated";
}

export function normalizePageStatus(value: unknown): WikiPageStatus {
  if (value === "published" || value === "archived" || value === "draft") {
    return value;
  }
  return "draft";
}

export function normalizeSlug(raw: string, fallback = "page"): string {
  const lower = (raw || "").trim().toLowerCase();
  let transliterated = "";
  for (const char of lower) {
    if (char in CYRILLIC_MAP) {
      transliterated += CYRILLIC_MAP[char];
    } else {
      transliterated += char;
    }
  }
  const cleaned = transliterated
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

export function requireSuperuser(actor: EndpointActor): void {
  if (!actor.superuser) {
    throw new EndpointError(
      403,
      "WIKI_FORBIDDEN",
      "Управлять пространствами Вики может только администратор.",
    );
  }
}

export function canEditSpace(
  actor: EndpointActor,
  space: SpaceRecordLike,
): boolean {
  if (actor.superuser) {
    return true;
  }
  const editPolicies = normalizePolicyIds(space.edit_policy_ids);
  if (editPolicies.length === 0) {
    return false;
  }
  const callerPolicies = new Set(actor.policyIds ?? []);
  return editPolicies.some((policyId) => callerPolicies.has(policyId));
}

export function canReadSpace(
  actor: EndpointActor,
  space: SpaceRecordLike,
): boolean {
  if (actor.superuser) {
    return true;
  }
  if (space.archived) {
    return false;
  }
  if (canEditSpace(actor, space)) {
    return true;
  }
  if (normalizeVisibility(space.visibility) === "authenticated") {
    return true;
  }
  const readPolicies = normalizePolicyIds(space.read_policy_ids);
  const callerPolicies = new Set(actor.policyIds ?? []);
  return readPolicies.some((policyId) => callerPolicies.has(policyId));
}

export function canReadPage(
  actor: EndpointActor,
  space: SpaceRecordLike,
  page: PageRecordLike,
): boolean {
  if (!canReadSpace(actor, space)) {
    return false;
  }
  const status = normalizePageStatus(page.status);
  if (status === "published") {
    return true;
  }
  if (canEditSpace(actor, space)) {
    return true;
  }
  return Boolean(page.author_id && page.author_id === actor.id);
}

export function actorDisplayName(actor: EndpointActor): string {
  const name = actor.displayName?.trim();
  return name || (actor.kind === "service" ? "Сервис" : "Участник");
}
