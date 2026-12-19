"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PluginPageProps } from "@asmblyr-collaborative/kit/ui";
import { StatusBadge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { useConfirm } from "@asmblyr-collaborative/kit/ui/dialog";
import { EmptyState } from "@asmblyr-collaborative/kit/ui/empty-state";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { usePluginRouter } from "@asmblyr-collaborative/kit/ui/router";
import { Skeleton } from "@asmblyr-collaborative/kit/ui/skeleton";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import { useToast } from "@asmblyr-collaborative/kit/ui/toast";
import {
  AlertTriangle,
  BookOpen,
  ChevronRight,
  Code2,
  Eye,
  FilePlus2,
  FolderPlus,
  History,
  Save,
  Trash2,
} from "lucide-react";
import type {
  WikiPageDetail,
  WikiPageStatus,
  WikiPageTreeNode,
  WikiRevisionSummary,
  WikiSearchHit,
  WikiSpaceSummary,
} from "../../shared/types.ts";
import {
  createWikiPage,
  createWikiSpace,
  deleteWikiPage,
  fetchCollaborativePolicies,
  fetchReadableCollections,
  fetchWikiPage,
  fetchWikiRevisions,
  fetchWikiTree,
  listWikiSpaces,
  restoreWikiRevision,
  searchWikiPages,
  updateWikiPage,
  updateWikiSpace,
  type WikiCollectionMeta,
  type WikiPolicyOption,
} from "../api/wiki.ts";
import { RevisionsSheet } from "../components/revisions-sheet.tsx";
import {
  SpaceSettingsSheet,
  type SpaceFormValue,
} from "../components/space-settings-sheet.tsx";
import { WikiSidebar } from "../components/wiki-sidebar.tsx";
import { WikiEditor } from "../editor/wiki-editor.tsx";

const STATUS_META: Record<
  WikiPageStatus,
  { label: string; tone: "ok" | "warn" | "neutral" }
> = {
  published: { label: "Опубликовано", tone: "ok" },
  draft: { label: "Черновик", tone: "warn" },
  archived: { label: "В архиве", tone: "neutral" },
};

export function WikiWorkspacePage(props: PluginPageProps) {
  const { request, onStateChange } = props;
  const router = usePluginRouter();
  const confirm = useConfirm();
  const { toast } = useToast();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const focusTitleNextRef = useRef(false);

  const [spaces, setSpaces] = useState<WikiSpaceSummary[]>([]);
  const [canCreateSpace, setCanCreateSpace] = useState(false);
  const [collections, setCollections] = useState<WikiCollectionMeta[]>([]);
  const [policies, setPolicies] = useState<WikiPolicyOption[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(true);

  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [tree, setTree] = useState<WikiPageTreeNode[]>([]);
  const [activePage, setActivePage] = useState<WikiPageDetail | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);

  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [editorMode, setEditorMode] = useState<"visual" | "markdown">("visual");
  const [saving, setSaving] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<WikiSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const [spaceSheetOpen, setSpaceSheetOpen] = useState(false);
  const [editingSpace, setEditingSpace] = useState<WikiSpaceSummary | null>(
    null,
  );
  const [savingSpace, setSavingSpace] = useState(false);

  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [revisions, setRevisions] = useState<WikiRevisionSummary[]>([]);
  const [restoringRevision, setRestoringRevision] = useState(false);

  const dirty = Boolean(
    activePage &&
      activePage.canEdit &&
      (draftTitle !== activePage.title ||
        draftContent !== activePage.contentMd),
  );

  useEffect(() => {
    onStateChange({ dirty, busy: saving || savingSpace || restoringRevision });
  }, [dirty, saving, savingSpace, restoringRevision, onStateChange]);

  const activeSpace =
    spaces.find((space) => space.id === activeSpaceId) ?? spaces[0] ?? null;

  const loadSpaces = useCallback(async () => {
    setLoadingSpaces(true);
    try {
      const [result, readableCollections] = await Promise.all([
        listWikiSpaces(request),
        fetchReadableCollections(),
      ]);
      setSpaces(result.spaces);
      setCanCreateSpace(result.canCreateSpace);
      setCollections(readableCollections);
      if (result.canCreateSpace) {
        const policyList = await fetchCollaborativePolicies();
        setPolicies(policyList);
      }

      const urlSpaceSlug = router.searchParams.get("space");
      const matched = urlSpaceSlug
        ? result.spaces.find((space) => space.slug === urlSpaceSlug)
        : undefined;
      const nextSpace = matched ?? result.spaces[0] ?? null;
      setActiveSpaceId(nextSpace?.id ?? null);
    } catch (error) {
      toast({
        title: "Не удалось загрузить пространства Вики",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setLoadingSpaces(false);
    }
  }, [request, router.searchParams, toast]);

  useEffect(() => {
    void loadSpaces();
    // Load initial spaces once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshTree = useCallback(
    async (spaceId: string) => {
      try {
        const nodes = await fetchWikiTree(request, spaceId);
        setTree(nodes);
        return nodes;
      } catch {
        setTree([]);
        return [];
      }
    },
    [request],
  );

  const openPage = useCallback(
    async (pageId: string, spaceSlug?: string) => {
      setLoadingPage(true);
      setConflictMessage(null);
      try {
        const detail = await fetchWikiPage(request, pageId);
        setActivePage(detail);
        setDraftTitle(detail.title);
        setDraftContent(detail.contentMd);
        router.setSearchParams(
          {
            ...(spaceSlug ? { space: spaceSlug } : {}),
            page: detail.id,
          },
          { replace: true },
        );
        if (focusTitleNextRef.current) {
          focusTitleNextRef.current = false;
          setTimeout(() => {
            titleInputRef.current?.focus();
            titleInputRef.current?.select();
          }, 0);
        }
      } catch (error) {
        toast({
          title: "Не удалось открыть страницу",
          description: error instanceof Error ? error.message : undefined,
          tone: "crit",
        });
      } finally {
        setLoadingPage(false);
      }
    },
    [request, router, toast],
  );

  useEffect(() => {
    if (!activeSpace) {
      setTree([]);
      setActivePage(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const nodes = await refreshTree(activeSpace.id);
      if (cancelled) {
        return;
      }
      const urlPage = router.searchParams.get("page");
      const target =
        (urlPage && nodes.find((node) => node.id === urlPage)) ||
        nodes[0] ||
        null;
      if (target) {
        await openPage(target.id, activeSpace.slug);
      } else {
        setActivePage(null);
        setDraftTitle("");
        setDraftContent("");
        router.setSearchParams(
          { space: activeSpace.slug, page: null },
          { replace: true },
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // React only when switching spaces.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSpace?.id]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchWikiPages(request, query)
        .then((hits) => {
          if (!cancelled) {
            setSearchResults(hits);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearching(false);
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [request, searchQuery]);

  async function confirmDiscardIfDirty(): Promise<boolean> {
    if (!dirty) {
      return true;
    }
    return confirm({
      title: "Есть несохранённые изменения",
      description: "Переключиться без сохранения правок?",
      confirmLabel: "Не сохранять",
    });
  }

  async function handleSelectSpace(spaceId: string) {
    if (spaceId === activeSpace?.id) {
      return;
    }
    if (!(await confirmDiscardIfDirty())) {
      return;
    }
    setActiveSpaceId(spaceId);
  }

  async function handleSelectPage(pageId: string) {
    if (pageId === activePage?.id) {
      return;
    }
    if (!(await confirmDiscardIfDirty())) {
      return;
    }
    await openPage(pageId, activeSpace?.slug);
  }

  async function handleSelectSearchHit(hit: WikiSearchHit) {
    if (!(await confirmDiscardIfDirty())) {
      return;
    }
    setSearchQuery("");
    if (hit.spaceId !== activeSpace?.id) {
      router.setSearchParams({ space: hit.spaceSlug, page: hit.pageId });
      setActiveSpaceId(hit.spaceId);
    } else {
      await openPage(hit.pageId, hit.spaceSlug);
    }
  }

  async function handleCreatePage(parentId: string | null) {
    if (!activeSpace) {
      return;
    }
    if (!(await confirmDiscardIfDirty())) {
      return;
    }
    setSaving(true);
    try {
      const created = await createWikiPage(request, {
        spaceId: activeSpace.id,
        parentId,
        title: "Без названия",
        contentMd: "",
        status: "draft",
      });
      await refreshTree(activeSpace.id);
      focusTitleNextRef.current = true;
      await openPage(created.id, activeSpace.slug);
    } catch (error) {
      toast({
        title: "Не удалось создать страницу",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setSaving(false);
    }
  }

  const handleSavePage = useCallback(
    async (options?: { status?: WikiPageStatus; forceOverwrite?: boolean }) => {
      if (!activePage || !activePage.canEdit) {
        return;
      }
      setSaving(true);
      setConflictMessage(null);
      try {
        const updated = await updateWikiPage(request, activePage.id, {
          title: draftTitle.trim() || "Без названия",
          contentMd: draftContent,
          ...(options?.status ? { status: options.status } : {}),
          ...(options?.forceOverwrite
            ? {}
            : { expectedVersion: activePage.version }),
        });
        setActivePage(updated);
        setDraftTitle(updated.title);
        setDraftContent(updated.contentMd);
        if (activeSpace) {
          await refreshTree(activeSpace.id);
        }
        toast({
          title: options?.status === "published" ? "Опубликовано" : "Сохранено",
          tone: "ok",
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Не удалось сохранить.";
        if (message.includes("уже была обновлена")) {
          setConflictMessage(message);
        } else {
          toast({
            title: "Ошибка сохранения",
            description: message,
            tone: "crit",
          });
        }
      } finally {
        setSaving(false);
      }
    },
    [
      activePage,
      activeSpace,
      draftContent,
      draftTitle,
      refreshTree,
      request,
      toast,
    ],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        if (activePage?.canEdit) {
          event.preventDefault();
          void handleSavePage();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePage?.canEdit, handleSavePage]);

  async function handleDeletePage() {
    if (!activePage || !activeSpace) {
      return;
    }
    const confirmed = await confirm({
      title: `Удалить страницу «${activePage.title}»?`,
      description:
        "Дочерние страницы не будут удалены — они поднимутся на уровень выше.",
      tone: "danger",
      confirmLabel: "Удалить",
    });
    if (!confirmed) {
      return;
    }
    setSaving(true);
    try {
      await deleteWikiPage(request, activePage.id);
      const nodes = await refreshTree(activeSpace.id);
      toast({ title: "Страница удалена", tone: "ok" });
      if (nodes.length > 0) {
        await openPage(nodes[0].id, activeSpace.slug);
      } else {
        setActivePage(null);
        setDraftTitle("");
        setDraftContent("");
      }
    } catch (error) {
      toast({
        title: "Не удалось удалить страницу",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSpace(values: SpaceFormValue) {
    setSavingSpace(true);
    try {
      if (editingSpace) {
        const updated = await updateWikiSpace(request, editingSpace.id, values);
        setSpaces((prev) =>
          prev.map((space) => (space.id === updated.id ? updated : space)),
        );
        toast({ title: "Пространство обновлено", tone: "ok" });
      } else {
        const created = await createWikiSpace(request, values);
        setSpaces((prev) => [...prev, created]);
        setActiveSpaceId(created.id);
        toast({ title: "Пространство создано", tone: "ok" });
      }
      setSpaceSheetOpen(false);
    } catch (error) {
      toast({
        title: "Не удалось сохранить пространство",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setSavingSpace(false);
    }
  }

  async function handleOpenRevisions() {
    if (!activePage) {
      return;
    }
    setRevisionsOpen(true);
    setRevisionsLoading(true);
    try {
      const list = await fetchWikiRevisions(request, activePage.id);
      setRevisions(list);
    } catch (error) {
      toast({
        title: "Не удалось загрузить историю",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setRevisionsLoading(false);
    }
  }

  async function handleRestoreRevision(revision: WikiRevisionSummary) {
    if (!activePage) {
      return;
    }
    const confirmed = await confirm({
      title: `Восстановить версию v${revision.version}?`,
      description: "Текущая версия останется в истории изменений.",
      confirmLabel: "Восстановить",
    });
    if (!confirmed) {
      return;
    }
    setRestoringRevision(true);
    try {
      const restored = await restoreWikiRevision(
        request,
        activePage.id,
        revision.id,
      );
      setActivePage(restored);
      setDraftTitle(restored.title);
      setDraftContent(restored.contentMd);
      if (activeSpace) {
        await refreshTree(activeSpace.id);
      }
      setRevisionsOpen(false);
      toast({ title: `Восстановлено из v${revision.version}`, tone: "ok" });
    } catch (error) {
      toast({
        title: "Не удалось восстановить версию",
        description: error instanceof Error ? error.message : undefined,
        tone: "crit",
      });
    } finally {
      setRestoringRevision(false);
    }
  }

  if (loadingSpaces) {
    return (
      <div className="flex min-h-[70vh] gap-4 p-4">
        <Skeleton className="hidden h-[65vh] w-72 rounded-xl lg:block" />
        <Skeleton className="h-[65vh] flex-1 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-5rem)] w-full flex-col overflow-hidden rounded-xl border bg-background lg:flex-row">
      <WikiSidebar
        spaces={spaces}
        activeSpace={activeSpace}
        tree={tree}
        activePageId={activePage?.id ?? null}
        canCreateSpace={canCreateSpace}
        searchQuery={searchQuery}
        searchResults={searchResults}
        searching={searching}
        onSelectSpace={(id) => void handleSelectSpace(id)}
        onOpenNewSpace={() => {
          setEditingSpace(null);
          setSpaceSheetOpen(true);
        }}
        onOpenSpaceSettings={() => {
          setEditingSpace(activeSpace);
          setSpaceSheetOpen(true);
        }}
        onSelectPage={(id) => void handleSelectPage(id)}
        onCreatePage={(parentId) => void handleCreatePage(parentId)}
        onSearchChange={setSearchQuery}
        onClearSearch={() => setSearchQuery("")}
        onSelectSearchHit={(hit) => void handleSelectSearchHit(hit)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {!activeSpace ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              icon={<BookOpen className="size-8" />}
              title="Пространств Вики пока нет"
              description={
                canCreateSpace
                  ? "Создайте первое пространство, чтобы начать вести базу знаний с живыми данными из коллекций."
                  : "Попросите администратора создать пространство Вики и выдать доступ."
              }
              action={
                canCreateSpace ? (
                  <Button
                    type="button"
                    className="gap-2"
                    onClick={() => {
                      setEditingSpace(null);
                      setSpaceSheetOpen(true);
                    }}
                  >
                    <FolderPlus className="size-4" />
                    Создать пространство
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : loadingPage ? (
          <div className="mx-auto w-full max-w-4xl space-y-4 p-8">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : !activePage ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              icon={<FilePlus2 className="size-8" />}
              title={`Пространство «${activeSpace.title}» пустое`}
              description={
                activeSpace.canEdit
                  ? "Создайте первую страницу и редактируйте её прямо в рабочем поле с помощью / команд."
                  : "Здесь пока нет опубликованных страниц."
              }
              action={
                activeSpace.canEdit ? (
                  <Button
                    type="button"
                    className="gap-2"
                    onClick={() => void handleCreatePage(null)}
                  >
                    <FilePlus2 className="size-4" />
                    Новая страница
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-5 py-2.5">
              <nav
                aria-label="Путь к странице"
                className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"
              >
                <span className="truncate font-medium text-foreground">
                  {activeSpace.title}
                </span>
                {activePage.breadcrumbs.map((crumb) => (
                  <span
                    key={crumb.id}
                    className="flex items-center gap-1"
                  >
                    <ChevronRight className="size-3.5 shrink-0" />
                    <button
                      type="button"
                      onClick={() => void handleSelectPage(crumb.id)}
                      className="max-w-40 truncate hover:text-foreground hover:underline"
                    >
                      {crumb.title}
                    </button>
                  </span>
                ))}
                <ChevronRight className="size-3.5 shrink-0" />
                <StatusBadge tone={STATUS_META[activePage.status].tone}>
                  {STATUS_META[activePage.status].label}
                </StatusBadge>
                <span className="tabular-nums text-[11px]">
                  v{activePage.version}
                </span>
                {dirty && (
                  <span className="ml-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                    • есть правки
                  </span>
                )}
              </nav>

              <div className="flex flex-wrap items-center gap-1.5">
                {activePage.canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() =>
                      setEditorMode((mode) =>
                        mode === "visual" ? "markdown" : "visual",
                      )
                    }
                  >
                    {editorMode === "visual" ? (
                      <>
                        <Code2 className="size-3.5" />
                        Markdown
                      </>
                    ) : (
                      <>
                        <Eye className="size-3.5" />
                        Редактор
                      </>
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => void handleOpenRevisions()}
                >
                  <History className="size-3.5" />
                  История
                </Button>
                {activePage.canEdit && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      className="h-8 text-xs"
                      onClick={() =>
                        void handleSavePage({
                          status:
                            activePage.status === "published"
                              ? "draft"
                              : "published",
                        })
                      }
                    >
                      {activePage.status === "published"
                        ? "В черновик"
                        : "Опубликовать"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={saving || !dirty}
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => void handleSavePage()}
                    >
                      <Save className="size-3.5" />
                      {saving ? "Сохранение…" : "Сохранить"}
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      title="Удалить страницу"
                      aria-label="Удалить страницу"
                      onClick={() => void handleDeletePage()}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                )}
              </div>
            </header>

            {conflictMessage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-500/10 px-5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>{conflictMessage}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      void openPage(activePage.id, activeSpace.slug)
                    }
                  >
                    Загрузить актуальную
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() =>
                      void handleSavePage({ forceOverwrite: true })
                    }
                  >
                    Перезаписать
                  </Button>
                </div>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-4xl px-6 py-8 lg:px-10">
                {activePage.canEdit ? (
                  <Input
                    ref={titleInputRef}
                    value={draftTitle}
                    placeholder="Без названия"
                    aria-label="Заголовок страницы"
                    onChange={(event) => setDraftTitle(event.target.value)}
                    className="mb-2 h-auto border-0 bg-transparent px-1 py-1 text-3xl font-bold tracking-tight shadow-none focus-visible:ring-0"
                  />
                ) : (
                  <h1 className="mb-2 px-1 text-3xl font-bold tracking-tight">
                    {activePage.title}
                  </h1>
                )}

                <div className="mb-6 flex flex-wrap items-center gap-3 px-1 text-xs text-muted-foreground">
                  {activePage.updatedByName && (
                    <span>Обновил(а): {activePage.updatedByName}</span>
                  )}
                  <span>
                    {new Date(activePage.updatedAt).toLocaleString("ru-RU", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {activePage.canEdit && editorMode === "markdown" ? (
                  <Textarea
                    value={draftContent}
                    onChange={(event) => setDraftContent(event.target.value)}
                    rows={24}
                    placeholder="Пишите в формате Markdown…"
                    className="min-h-[460px] resize-y font-mono text-sm leading-relaxed"
                  />
                ) : (
                  <WikiEditor
                    request={request}
                    collections={collections}
                    value={draftContent}
                    editable={activePage.canEdit}
                    onChange={setDraftContent}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <SpaceSettingsSheet
        open={spaceSheetOpen}
        space={editingSpace}
        policies={policies}
        saving={savingSpace}
        onOpenChange={setSpaceSheetOpen}
        onSave={handleSaveSpace}
      />

      <RevisionsSheet
        open={revisionsOpen}
        loading={revisionsLoading}
        revisions={revisions}
        currentVersion={activePage?.version ?? 1}
        canEdit={Boolean(activePage?.canEdit)}
        restoring={restoringRevision}
        onOpenChange={setRevisionsOpen}
        onRestore={handleRestoreRevision}
      />
    </div>
  );
}
