import { ArrowUpRight } from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { itemLabelField } from "./item-label";
import { useRelationItems } from "./use-relation-items";
import type { Collection } from "./types";

export function RelationValue({
  collection,
  id,
  onOpen,
}: {
  collection: Collection;
  id: string;
  onOpen: () => void;
}) {
  const items = useRelationItems(
    collection.name,
    collection.primaryKey.name,
    itemLabelField(collection),
    id ? [id] : [],
    false,
    collection.displayTemplate,
  );
  if (!id) return <p className="text-sm text-muted-foreground">—</p>;
  const resolved = items.labels.get(id);
  if (resolved === undefined && !items.labelError && !id.startsWith("draft:")) {
    return (
      <span
        role="status"
        aria-label="…"
        className="inline-block h-4 w-28 animate-pulse rounded bg-muted align-middle"
      />
    );
  }
  // Never show a bare numeric key: prefix it with the target collection title.
  const label =
    resolved && resolved !== id
      ? resolved
      : `${collection.displayName || collection.name} #${id}`;
  if (collection.system) {
    return <p className="break-words text-sm">{label}</p>;
  }
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-auto max-w-full justify-start px-0 text-left font-normal"
      onClick={onOpen}
    >
      <span className="truncate">{label}</span>
      <ArrowUpRight className="size-4 shrink-0" />
    </Button>
  );
}
