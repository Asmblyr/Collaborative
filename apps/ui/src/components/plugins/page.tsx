"use client";

import { Suspense, useMemo } from "react";
import { notFound, useSearchParams } from "next/navigation";
import { usePluginPages, usePluginUiStatus } from "./registry";
import { pluginRequest } from "./request";
import { PluginUiHost } from "./ui-host";
import { PreparedPluginPage } from "./prepared-page";
import { PluginHostRouterProvider } from "./plugin-router-host";
import { Skeleton } from "@/components/ui/skeleton";
import { useUiCopy } from "@/lib/ui-copy";
import { Button } from "@asmblyr-collaborative/kit/ui/button";

function PluginPageSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex min-h-0 w-full flex-1 flex-col gap-5 py-2"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
      <Skeleton className="min-h-64 flex-1 rounded-xl" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function PluginPage({
  namespace,
  pageId,
}: {
  namespace: string;
  pageId: string;
}) {
  const copy = useUiCopy();

  const pages = usePluginPages();
  const { pending, failedNamespaces, retry } = usePluginUiStatus();
  const page = pages.find(
    (entry) => entry.namespace === namespace && entry.id === pageId,
  );
  const request = useMemo(
    () => pluginRequest(namespace, copy),
    [namespace, copy],
  );
  const draftId = useSearchParams().get("draft");

  if (!page || !page.component) {
    if (pending) {
      return (
        <div
          data-slot="plugin-page-host"
          className="@container flex min-h-0 w-full flex-1 flex-col"
        >
          <PluginPageSkeleton label={copy("Загрузка интерфейса расширения…")} />
        </div>
      );
    }
    if (failedNamespaces.includes(namespace)) {
      return (
        <div
          role="alert"
          className="space-y-3 rounded-xl border p-5"
        >
          <p>{copy("Не удалось загрузить интерфейс расширения.")}</p>
          <Button
            type="button"
            variant="outline"
            onClick={retry}
          >
            {copy("Попробовать снова")}
          </Button>
        </div>
      );
    }
    notFound();
  }
  const View = page.component;

  return (
    <div
      data-slot="plugin-page-host"
      className="@container flex min-h-0 w-full flex-1 flex-col"
    >
      <PluginUiHost key={page.href}>
        <Suspense
          fallback={
            <PluginPageSkeleton
              label={copy("Загрузка интерфейса расширения…")}
            />
          }
        >
          <PluginHostRouterProvider>
            <PreparedPluginPage
              key={page.href}
              namespace={namespace}
              pageId={pageId}
              draftId={draftId}
              component={View}
              request={request}
            />
          </PluginHostRouterProvider>
        </Suspense>
      </PluginUiHost>
    </div>
  );
}
