"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  FolderPlus,
  Lock,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import type {
  WikiPageTreeNode,
  WikiSearchHit,
  WikiSpaceSummary,
} from "../../shared/types.ts";

interface TreeBranchProps {
  node: WikiPageTreeNode;
  childrenMap: Map<string, WikiPageTreeNode[]>;
  activePageId: string | null;
  canEdit: boolean;
  depth: number;
  expanded: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelectPage: (id: string) => void;
  onCreateSubpage: (parentId: string) => void;
}

function TreeBranch({
  node,
  childrenMap,
  activePageId,
  canEdit,
  depth,
  expanded,
  onToggleExpand,
  onSelectPage,
  onCreateSubpage,
}: TreeBranchProps) {
  const children = childrenMap.get(node.id) ?? [];
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(node.id);
  const isActive = node.id === activePageId;

  return (
    <li>
      <div
        style={{ paddingLeft: `${Math.min(depth, 5) * 14 + 6}px` }}
        className={`group flex items-center gap-1 rounded-lg pr-1.5 py-1 text-sm transition-colors ${
          isActive
            ? "bg-accent font-medium text-accent-foreground"
            : "text-foreground/85 hover:bg-muted/80"
        }`}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggleExpand(node.id)}
          className={`flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground ${
            hasChildren
              ? "hover:bg-background/70"
              : "opacity-0 pointer-events-none"
          }`}
          aria-label={isExpanded ? "Свернуть раздел" : "Развернуть раздел"}
        >
          {isExpanded ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onSelectPage(node.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left"
        >
          <FileText className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{node.title}</span>
          {node.status === "draft" && (
            <span className="ml-auto shrink-0 rounded bg-amber-500/15 px-1 text-[10px] font-normal text-amber-700 dark:text-amber-400">
              черн.
            </span>
          )}
        </button>
        {canEdit && (
          <button
            type="button"
            title="Создать подстраницу"
            aria-label={`Создать подстраницу в ${node.title}`}
            onClick={(event) => {
              event.stopPropagation();
              onCreateSubpage(node.id);
            }}
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-foreground group-hover:opacity-100 focus:opacity-100"
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
      {hasChildren && isExpanded && (
        <ul className="space-y-0.5">
          {children.map((child) => (
            <TreeBranch
              key={child.id}
              node={child}
              childrenMap={childrenMap}
              activePageId={activePageId}
              canEdit={canEdit}
              depth={depth + 1}
              expanded={expanded}
              onToggleExpand={onToggleExpand}
              onSelectPage={onSelectPage}
              onCreateSubpage={onCreateSubpage}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function WikiSidebar({
  spaces,
  activeSpace,
  tree,
  activePageId,
  canCreateSpace,
  searchQuery,
  searchResults,
  searching,
  onSelectSpace,
  onOpenNewSpace,
  onOpenSpaceSettings,
  onSelectPage,
  onCreatePage,
  onSearchChange,
  onClearSearch,
  onSelectSearchHit,
}: {
  spaces: WikiSpaceSummary[];
  activeSpace: WikiSpaceSummary | null;
  tree: WikiPageTreeNode[];
  activePageId: string | null;
  canCreateSpace: boolean;
  searchQuery: string;
  searchResults: WikiSearchHit[];
  searching: boolean;
  onSelectSpace: (spaceId: string) => void;
  onOpenNewSpace: () => void;
  onOpenSpaceSettings: () => void;
  onSelectPage: (pageId: string) => void;
  onCreatePage: (parentId: string | null) => void;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onSelectSearchHit: (hit: WikiSearchHit) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const { roots, childrenMap } = useMemo(() => {
    const ids = new Set(tree.map((node) => node.id));
    const map = new Map<string, WikiPageTreeNode[]>();
    const rootNodes: WikiPageTreeNode[] = [];
    for (const node of tree) {
      if (node.parentId && ids.has(node.parentId)) {
        const list = map.get(node.parentId) ?? [];
        list.push(node);
        map.set(node.parentId, list);
      } else {
        rootNodes.push(node);
      }
    }
    return { roots: rootNodes, childrenMap: map };
  }, [tree]);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleCreateSubpage(parentId: string) {
    setExpanded((prev) => new Set(prev).add(parentId));
    onCreatePage(parentId);
  }

  const showSearchResults = searchQuery.trim().length > 0;

  return (
    <aside className="flex w-full shrink-0 flex-col border-b bg-muted/15 lg:w-72 lg:border-r lg:border-b-0">
      <div className="space-y-2.5 border-b p-3">
        <div className="flex items-center gap-1.5">
          {spaces.length > 0 ? (
            <Select
              value={activeSpace?.id ?? ""}
              onValueChange={onSelectSpace}
            >
              <SelectTrigger className="h-9 flex-1 bg-background text-sm font-medium">
                <SelectValue placeholder="Выберите пространство" />
              </SelectTrigger>
              <SelectContent>
                {spaces.map((space) => (
                  <SelectItem
                    key={space.id}
                    value={space.id}
                  >
                    <span className="flex items-center gap-1.5">
                      {space.visibility === "restricted" && (
                        <Lock className="size-3 text-muted-foreground" />
                      )}
                      <span>{space.title}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="flex-1 text-sm font-medium text-muted-foreground">
              Нет пространств
            </span>
          )}
          {canCreateSpace && (
            <>
              {activeSpace && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  title="Настройки пространства"
                  aria-label="Настройки пространства"
                  onClick={onOpenSpaceSettings}
                >
                  <Settings className="size-4" />
                </Button>
              )}
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                title="Новое пространство"
                aria-label="Новое пространство"
                onClick={onOpenNewSpace}
              >
                <FolderPlus className="size-4" />
              </Button>
            </>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            placeholder="Поиск по страницам…"
            className="h-8 bg-background pl-8 pr-7 text-xs"
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Очистить поиск"
              onClick={onClearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {showSearchResults ? (
          <div className="space-y-1">
            <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
              {searching ? "Поиск…" : `Найдено: ${searchResults.length}`}
            </div>
            {searchResults.map((hit) => (
              <button
                key={hit.pageId}
                type="button"
                onClick={() => onSelectSearchHit(hit)}
                className="w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted"
              >
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {hit.title}
                  </span>
                  {hit.status === "draft" && (
                    <Badge
                      variant="secondary"
                      className="text-[10px]"
                    >
                      черн.
                    </Badge>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {hit.spaceTitle}
                </div>
                {hit.snippet && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {hit.snippet}
                  </p>
                )}
              </button>
            ))}
          </div>
        ) : (
          <>
            {activeSpace?.canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mb-1.5 w-full justify-start gap-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => onCreatePage(null)}
              >
                <FilePlus2 className="size-3.5" />
                Новая страница
              </Button>
            )}
            {roots.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                {activeSpace
                  ? "В этом пространстве пока нет страниц."
                  : "Создайте пространство, чтобы начать."}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {roots.map((node) => (
                  <TreeBranch
                    key={node.id}
                    node={node}
                    childrenMap={childrenMap}
                    activePageId={activePageId}
                    canEdit={Boolean(activeSpace?.canEdit)}
                    depth={0}
                    expanded={expanded}
                    onToggleExpand={toggleExpand}
                    onSelectPage={onSelectPage}
                    onCreateSubpage={handleCreateSubpage}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
