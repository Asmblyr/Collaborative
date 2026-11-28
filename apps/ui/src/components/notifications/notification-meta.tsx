"use client";
import type {
  AdaptiveCard,
  AdaptiveCardElement,
  NotificationCategory,
  NotificationItem,
} from "@asmblyr-collaborative/contracts";
import {
  AtSign,
  Bell,
  CheckCircle2,
  GitBranch,
  Info,
  MessageSquare,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; icon: LucideIcon; badgeClass: string }
> = {
  comment: {
    label: "Обсуждение",
    icon: MessageSquare,
    badgeClass: "bg-muted text-muted-foreground",
  },
  mention: {
    label: "Упоминание",
    icon: AtSign,
    badgeClass: "bg-primary/15 text-primary",
  },
  assignment: {
    label: "Назначение",
    icon: UserCheck,
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  action: {
    label: "Действие",
    icon: CheckCircle2,
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  workflow: {
    label: "Процесс",
    icon: GitBranch,
    badgeClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  },
  system: {
    label: "Система",
    icon: Info,
    badgeClass: "bg-muted text-muted-foreground",
  },
};

export function categoryMeta(category: NotificationCategory) {
  return (
    CATEGORY_META[category] ?? {
      label: "Событие",
      icon: Bell,
      badgeClass: "bg-muted text-muted-foreground",
    }
  );
}

export function formatRecordRef(item: NotificationItem): string {
  if (item.itemLabel) {
    return item.itemLabel;
  }
  return `#${item.item.length > 16 ? `${item.item.slice(0, 12)}…` : item.item}`;
}

export function collectionLabel(
  item: NotificationItem,
  collections: readonly { name: string; displayName?: string | null }[],
): string {
  return (
    collections.find((entry) => entry.name === item.collection)?.displayName ||
    item.collectionDisplayName ||
    item.collection
  );
}

function hasInputElement(elements: readonly AdaptiveCardElement[]): boolean {
  for (const element of elements) {
    if (
      element.type === "Input.Text" ||
      element.type === "Input.ChoiceSet" ||
      element.type === "Input.Toggle"
    ) {
      return true;
    }
    if (element.type === "Container" && hasInputElement(element.items)) {
      return true;
    }
    if (
      element.type === "ColumnSet" &&
      element.columns.some((col) => hasInputElement(col.items))
    ) {
      return true;
    }
  }
  return false;
}

export function cardHasInputs(card: AdaptiveCard | null): boolean {
  return card ? hasInputElement(card.body) : false;
}

export function cardHasExecuteActions(card: AdaptiveCard | null): boolean {
  return Boolean(
    card?.actions?.some((action) => action.type === "Action.Execute"),
  );
}
