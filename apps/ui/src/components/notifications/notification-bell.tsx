"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  BellOff,
  CheckCheck,
  Layers,
  Settings2,
} from "lucide-react";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import type { NotificationItem } from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { navigateWithEditorGuard } from "@/components/ui/use-editor-navigation-guard";
import { useUiCopy } from "@/lib/ui-copy";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { AdaptiveCardRenderer } from "./adaptive-card-renderer";
import { notificationHref } from "./location";
import {
  cardHasExecuteActions,
  cardHasInputs,
  categoryMeta,
  collectionLabel,
  formatRecordRef,
} from "./notification-meta";
import { useNotifications } from "./use-notifications";

export function NotificationBell({
  collections,
}: {
  collections: readonly { name: string; displayName?: string | null }[];
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const inbox = useNotifications({
    unreadOnly,
    enableBackgroundFallback: true,
  });
  const router = useRouter();
  const workspace = useWorkspace();
  const [open, setOpen] = useState(false);
  const unread = inbox.result?.unread ?? 0;
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  function pushHref(href: string) {
    setOpen(false);
    router.push(workspace?.href(href) ?? href, { scroll: false });
  }

  function select(
    item: NotificationItem,
    target: "record" | "panel" = "panel",
  ) {
    navigateWithEditorGuard(() => {
      const href = notificationHref(item, target);
      if (item.readAt) {
        pushHref(href);
        return;
      }
      void inbox.read(item.id).then((success) => {
        if (!success) return;
        pushHref(href);
      });
    });
  }

  function openCenter(notificationId?: string) {
    navigateWithEditorGuard(() => {
      const href = notificationId
        ? `/notifications?id=${encodeURIComponent(notificationId)}`
        : "/notifications";
      pushHref(href);
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) void inbox.refresh();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-8 shrink-0"
          aria-label={`${copy("Уведомления")}${unread ? ` · ${unread}` : ""}`}
          title={copy("Уведомления")}
        >
          <Bell className="size-4" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={copy("Уведомления")}
        className="w-[min(26rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">{copy("Уведомления")}</h2>
            <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-[11px]">
              <button
                type="button"
                className={`rounded px-2 py-0.5 transition-colors ${!unreadOnly ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => setUnreadOnly(false)}
              >
                {copy("Все")}
              </button>
              <button
                type="button"
                className={`rounded px-2 py-0.5 transition-colors ${unreadOnly ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => setUnreadOnly(true)}
              >
                {copy("Новые")}
                {unread > 0 ? ` (${unread})` : ""}
              </button>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={!unread || inbox.pending}
            onClick={() => void inbox.read()}
          >
            <CheckCheck className="size-3.5" />
            {copy("Прочитать все")}
          </Button>
        </div>

        {inbox.error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-b px-4 py-3 text-xs text-destructive"
          >
            {copy("Не удалось обновить уведомления")}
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
          <p
            role="status"
            className="px-4 py-10 text-center text-sm text-muted-foreground"
          >
            {copy("Загрузка уведомлений…")}
          </p>
        )}

        {inbox.result?.total === 0 && (
          <div className="space-y-2 px-6 py-10 text-center">
            <BellOff className="mx-auto mb-3 size-6 text-muted-foreground/70" />
            <p className="text-sm font-medium">
              {unreadOnly
                ? copy("Нет непрочитанных уведомлений")
                : copy("Пока нет уведомлений")}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy(
                "Здесь появляются упоминания, назначения, интерактивные карточки и ответы в отслеживаемых обсуждениях.",
              )}
            </p>
          </div>
        )}

        {inbox.result && inbox.result.total > 0 && (
          <div className="max-h-[min(28rem,62dvh)] overflow-y-auto overscroll-contain p-1">
            <ul className="space-y-1">
              {inbox.result.data.map((item) => {
                const meta = categoryMeta(item.category);
                const interactiveInputs = cardHasInputs(item.card);
                const hasQuickActions =
                  cardHasExecuteActions(item.card) && !interactiveInputs;
                return (
                  <li
                    key={item.id}
                    className={`rounded-lg transition-colors ${item.readAt ? "hover:bg-accent/50" : "bg-primary/5 hover:bg-primary/10"}`}
                  >
                    <button
                      type="button"
                      className="flex w-full gap-3 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      disabled={inbox.pending}
                      onClick={() => select(item)}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${item.readAt ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"}`}
                      >
                        {(item.actorName || copy("Участник")).slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                          <span className="truncate">
                            {item.actorName || copy("Система")}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-1.5 py-0.25 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {copy(meta.label)}
                          </span>
                          {!item.readAt && (
                            <span
                              className="size-1.5 shrink-0 rounded-full bg-primary"
                              aria-label={copy("Непрочитанное")}
                            />
                          )}
                        </span>
                        {item.title && (
                          <span className="block truncate text-xs font-semibold text-foreground">
                            {item.title}
                          </span>
                        )}
                        <span className="line-clamp-2 block break-words text-sm leading-snug">
                          {item.preview}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                          <span
                            className="truncate"
                            title={item.item}
                          >
                            {collectionLabel(item, collections)} ·{" "}
                            {formatRecordRef(item)}
                          </span>
                          <time dateTime={item.createdAt}>
                            {date.format(new Date(item.createdAt))}
                          </time>
                        </span>
                      </span>
                    </button>

                    {hasQuickActions && item.card && (
                      <div className="px-3 pb-2.5 pl-13">
                        <AdaptiveCardRenderer
                          card={{ ...item.card, body: [] }}
                          compact
                          disabled={inbox.pending}
                          onExecute={(actionId, inputs) =>
                            inbox.executeAction(item.id, actionId, inputs)
                          }
                          onNavigate={(target) => select(item, target)}
                        />
                      </div>
                    )}

                    {interactiveInputs && (
                      <div className="flex justify-end px-3 pb-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => openCenter(item.id)}
                        >
                          <Layers className="size-3" />
                          {copy("Открыть карточку")}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {inbox.result.data.length < inbox.result.total && (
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
        )}

        <div className="flex items-center justify-between gap-1 border-t px-3 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 flex-1 justify-between px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => openCenter()}
          >
            <span>{copy("Центр уведомлений")}</span>
            <ArrowUpRight className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
            title={copy("Каналы уведомлений")}
            aria-label={copy("Каналы уведомлений")}
            onClick={() =>
              navigateWithEditorGuard(() =>
                pushHref("/settings?tab=notifications"),
              )
            }
          >
            <Settings2 className="size-3.5" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
