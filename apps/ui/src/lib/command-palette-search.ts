export interface PaletteSearchable {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly keywords?: readonly (string | undefined | null)[];
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase().replaceAll("ё", "е");
}

/**
 * Score a candidate against a query string.
 * Returns 0 when not matched; higher positive scores indicate better matches.
 */
export function scorePaletteMatch(
  candidate: PaletteSearchable,
  rawQuery: string,
): number {
  const query = normalize(rawQuery);
  if (!query) {
    return 1;
  }
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return 1;
  }

  const title = normalize(candidate.title);
  const subtitle = candidate.subtitle ? normalize(candidate.subtitle) : "";
  const extra = (candidate.keywords ?? [])
    .filter((entry): entry is string => Boolean(entry))
    .map(normalize);
  const haystack = [title, subtitle, ...extra].filter(Boolean).join(" ");

  // Every whitespace-separated query token must match somewhere.
  let totalScore = 0;
  for (const token of tokens) {
    if (title === token) {
      totalScore += 120;
    } else if (title.startsWith(token)) {
      totalScore += 90;
    } else if (
      title.includes(` ${token}`) ||
      title.includes(`-${token}`) ||
      title.includes(`_${token}`) ||
      title.includes(`/${token}`)
    ) {
      totalScore += 75;
    } else if (title.includes(token)) {
      totalScore += 60;
    } else if (subtitle.startsWith(token)) {
      totalScore += 45;
    } else if (subtitle.includes(token)) {
      totalScore += 35;
    } else if (extra.some((field) => field.startsWith(token))) {
      totalScore += 30;
    } else if (extra.some((field) => field.includes(token))) {
      totalScore += 20;
    } else if (isSubsequence(token, haystack)) {
      totalScore += 10;
    } else {
      return 0;
    }
  }

  return totalScore;
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 2) {
    return false;
  }
  let pos = 0;
  for (let i = 0; i < haystack.length && pos < needle.length; i += 1) {
    if (haystack[i] === needle[pos]) {
      pos += 1;
    }
  }
  return pos === needle.length;
}

export function filterPaletteItems<T extends PaletteSearchable>(
  items: readonly T[],
  query: string,
  limit = 8,
): T[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return items.slice(0, limit);
  }
  return items
    .map((item) => ({ item, score: scorePaletteMatch(item, trimmed) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.title.localeCompare(b.item.title);
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}
