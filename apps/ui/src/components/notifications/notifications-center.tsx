"use client";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  BellOff,
  Check,
  CheckCheck,
  Search,
  Settings2,
} from "lucide-react";
import {
  notificationCategories,
  type NotificationCategory,
  type NotificationItem,
} from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useUiCopy } from "@/lib/ui-copy";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { AdaptiveCardRenderer } from "./adaptive-card-renderer";
import { notificationHref } from "./location";
import {
  categoryMeta,
  collectionLabel,
  formatRecordRef,
} from "./notification-meta";
import { useNotifications } from "./use-notifications";

export function NotificationsCenter({
  collections,
}: {
  collections: readonly { name: string; displayName?: string | null }[];
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const workspace = useWorkspace();

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [category, setCategory] = useState<NotificationCategory | undefined>(
    undefined,
  );
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    searchParams.get("id"),
  );

  const inbox = useNotifications({ unreadOnly, category });
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );

  const filteredItems = useMemo(() => {
    const items = inbox.result?.data ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => {
      const col = collectionLabel(item, collections).toLowerCase();
      return (
        item.preview.toLowerCase().includes(needle) ||
        (item.title ?? "").toLowerCase().includes(needle) ||
        (item.actorName ?? "").toLowerCase().includes(needle) ||
        (item.itemLabel ?? "").toLowerCase().includes(needle) ||
        col.includes(needle)
      );
    });
  }, [inbox.result, query, collections]);

  const activeItem: NotificationItem | null = useMemo(() => {
    if (!filteredItems.length) return null;
    if (selectedId) {
      const exact = filteredItems.find((item) => item.id === selectedId);
      if (exact) return exact;
    }
    return filteredItems[0];
  }, [filteredItems, selectedId]);

  function openRecord(
    item: NotificationItem,
    target: "record" | "panel" = "panel",
  ) {
    const href = notificationHref(item, target);
    const fullHref = workspace?.href(href) ?? href;
    if (!item.readAt) {
      void inbox.read(item.id);
    }
    router.push(fullHref, { scroll: false });
  }

  const unread = inbox.result?.unread ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {copy("Центр уведомлений")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {copy(
              "Упоминания, назначения, обсуждения и интерактивные карточки действий.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              router.push(
                workspace?.href("/settings?tab=notifications") ??
                  "/settings?tab=notifications",
              )
            }
          >
            <Settings2 className="size-4" />
            {copy("Каналы и push")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!unread || inbox.pending}
            onClick={() => void inbox.read()}
          >
            <CheckCheck className="size-4" />
            {copy("Прочитать все")}
            {unread > 0 ? ` (${unread})` : ""}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 transition-colors ${!unreadOnly ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
            onClick={() => setUnreadOnly(false)}
          >
            {copy("Все")}
          </button>
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 transition-colors ${unreadOnly ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
            onClick={() => setUnreadOnly(true)}
          >
            {copy("Непрочитанные")}
            {unread > 0 ? ` (${unread})` : ""}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={category === undefined ? "default" : "ghost"}
            className="h-7 px-2.5 text-xs"
            onClick={() => setCategory(undefined)}
          >
            {copy("Все типы")}
          </Button>
          {notificationCategories.map((entry) => {
            const meta = categoryMeta(entry);
            return (
              <Button
                key={entry}
                type="button"
                size="sm"
                variant={category === entry ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() =>
                  setCategory((current) =>
                    current === entry ? undefined : entry,
                  )
                }
              >
                {copy(meta.label)}
              </Button>
            );
          })}
        </div>

        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={copy("Поиск по уведомлениям…")}
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {inbox.error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive"
        >
          <span>{copy("Не удалось загрузить уведомления")}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void inbox.refresh()}
            disabled={inbox.pending}
          >
            {copy("Повторить")}
          </Button>
        </div>
      )}

      {!inbox.result && !inbox.error && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {copy("Загрузка уведомлений…")}
        </p>
      )}

      {inbox.result && filteredItems.length === 0 && (
        <div className="rounded-xl border border-dashed py-14 text-center">
          <BellOff className="mx-auto mb-3 size-7 text-muted-foreground/70" />
          <p className="text-sm font-medium">{copy("Уведомлений нет")}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {copy("Попробуйте изменить фильтры или дождитесь новых событий.")}
          </p>
        </div>
      )}

      {filteredItems.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[24rem_minmax(0,1fr)]">
          <div className="max-h-[70dvh] space-y-1 overflow-y-auto rounded-xl border bg-card p-1.5">
            {filteredItems.map((item) => {
              const meta = categoryMeta(item.category);
              const selected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`flex w-full gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${selected ? "bg-accent text-accent-foreground" : item.readAt ? "hover:bg-accent/50" : "bg-primary/5 hover:bg-primary/10"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${item.readAt ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"}`}
                  >
                    {(item.actorName || copy("С")).slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                      <span className="truncate">
                        {item.actorName || copy("Система")}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.25 text-[10px] font-medium ${meta.badgeClass}`}
                      >
                        {copy(meta.label)}
                      </span>
                      {!item.readAt && (
                        <span className="size-1.5 rounded-full bg-primary" />
                      )}
                    </span>
                    {item.title && (
                      <span className="block truncate text-xs font-semibold">
                        {item.title}
                      </span>
                    )}
                    <span className="line-clamp-2 block break-words text-xs text-muted-foreground">
                      {item.preview}
                    </span>
                    <span className="flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                      <span className="truncate">
                        {collectionLabel(item, collections)} ·{" "}
                        {formatRecordRef(item)}
                      </span>
                      <time dateTime={item.createdAt}>
                        {date.format(new Date(item.createdAt))}
                      </time>
                    </span>
                  </span>
                </button>
              );
            })}
            {inbox.result && inbox.result.data.length < inbox.result.total && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={inbox.showMore}
              >
                {copy("Показать ещё")}
              </Button>
            )}
          </div>

          {activeItem && (
            <div className="space-y-4 rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${categoryMeta(activeItem.category).badgeClass}`}
                    >
                      {copy(categoryMeta(activeItem.category).label)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {activeItem.actorName || copy("Система")} ·{" "}
                      <time dateTime={activeItem.createdAt}>
                        {date.format(new Date(activeItem.createdAt))}
                      </time>
                    </span>
                  </div>
                  <h2 className="text-base font-semibold">
                    {activeItem.title ||
                      `${collectionLabel(activeItem, collections)} · ${formatRecordRef(activeItem)}`}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {collectionLabel(activeItem, collections)} ·{" "}
                    {formatRecordRef(activeItem)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!activeItem.readAt && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={inbox.pending}
                      onClick={() => void inbox.read(activeItem.id)}
                    >
                      <Check className="size-3.5" />
                      {copy("Прочитано")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openRecord(activeItem)}
                  >
                    {copy("Открыть запись")}
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                </div>
              </div>

              {activeItem.card ? (
                <AdaptiveCardRenderer
                  key={activeItem.id}
                  card={activeItem.card}
                  disabled={inbox.pending}
                  onExecute={(actionId, inputs) =>
                    inbox.executeAction(activeItem.id, actionId, inputs)
                  }
                  onNavigate={(target) => openRecord(activeItem, target)}
                />
              ) : (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                  {activeItem.preview}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
