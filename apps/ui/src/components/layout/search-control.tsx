"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { collectionHref } from "@/lib/item-location";
import { useUiCopy } from "@/lib/ui-copy";

const subscribe = () => () => {};

function readShortcutLabel(): string {
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘K" : "Ctrl+K";
}

export function SearchControl({
  collection,
  localLabel,
  onOpenCommandPalette,
}: {
  collection?: string;
  localLabel?: string;
  collections?: readonly { name: string; displayName?: string | null }[];
  onOpenCommandPalette?: () => void;
}) {
  const copy = useUiCopy();

  const scoped = Boolean(collection || localLabel);
  const pathname = usePathname();
  const scopedPath = collection ? collectionHref(collection) : pathname;
  const router = useRouter();
  const [, startTransition] = useTransition();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(() => params.get("q") ?? "");
  const shortcutLabel = useSyncExternalStore(
    subscribe,
    readShortcutLabel,
    () => "Ctrl+K",
  );
  const query = value.trim();
  const urlQuery = params.get("q") ?? "";

  useEffect(() => {
    if (document.activeElement !== input.current) {
      setValue(urlQuery);
    }
  }, [urlQuery]);

  useEffect(() => {
    if (!scoped || pathname !== scopedPath || query === urlQuery) {
      return;
    }
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (query) {
        next.set("q", query);
      } else {
        next.delete("q");
      }
      next.delete("page");
      if (collection && !urlQuery && query) {
        next.set("order", "relevance");
      }
      if (collection && !query) {
        next.set("order", "field");
      }
      startTransition(() => {
        router.replace(`${scopedPath}${next.size ? `?${next}` : ""}`, {
          scroll: false,
        });
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    collection,
    scoped,
    scopedPath,
    params,
    pathname,
    query,
    router,
    startTransition,
    urlQuery,
  ]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scoped) {
      onOpenCommandPalette?.();
      return;
    }
    const next = new URLSearchParams(params.toString());
    if (query) {
      next.set("q", query);
    } else {
      next.delete("q");
    }
    next.delete("page");
    if (collection && !urlQuery && query) {
      next.set("order", "relevance");
    }
    if (collection && !query) {
      next.set("order", "field");
    }
    startTransition(() => {
      router.replace(`${scopedPath}${next.size ? `?${next}` : ""}`, {
        scroll: false,
      });
    });
    input.current?.blur();
  }

  // Global pages: crisp trigger button that opens the ⌘K Command Palette immediately.
  if (!scoped) {
    return (
      <button
        type="button"
        onClick={onOpenCommandPalette}
        aria-label={copy("Глобальный поиск")}
        className="relative flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-background/80 pl-2.5 pr-20 text-left text-sm text-muted-foreground shadow-xs transition-colors hover:border-foreground/20 hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-64 sm:flex-none lg:w-80"
      >
        <Search
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 flex-1 truncate">{copy("Поиск везде")}</span>
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block"
        >
          {shortcutLabel}
        </kbd>
      </button>
    );
  }

  // Scoped collection/files page: keep inline table filter + clickable ⌘K palette trigger.
  return (
    <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none lg:w-80">
      <form
        onSubmit={submit}
        role="search"
        className="relative"
      >
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={input}
          type="search"
          aria-label={copy("Поиск в {{value0}}", {
            value0: localLabel ?? collection,
          })}
          placeholder={copy("Поиск в {{value0}}", {
            value0: localLabel ?? collection,
          })}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          maxLength={100}
          autoComplete="off"
          className="pl-9 pr-20 text-ellipsis"
        />
        {!value && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={copy("Глобальный поиск")}
            onClick={onOpenCommandPalette}
            className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-block"
          >
            {shortcutLabel}
          </button>
        )}
      </form>
      {query && (
        <Link
          href={`/search?q=${encodeURIComponent(query)}`}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {copy("Везде")}
        </Link>
      )}
    </div>
  );
}
