"use client";

import { useMemo, useRef, useState } from "react";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { ChevronRight, Folder, Search, X } from "lucide-react";
import { Collapsible } from "radix-ui";
import { isCollectionPath } from "@/lib/item-location";
import {
  collectionTree,
  flattenCollections,
  type CollectionNode,
  type NavigableCollection,
} from "@/lib/collection-tree";
import type { CollectionFolder } from "@/components/items/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { CollectionIcon } from "./lucide-icon";
import { useNavigationSettings } from "./navigation-settings-provider";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";

interface NavigationProps {
  pathname: string;
  onNavigate: () => void;
}

const COMPACT_FOLDER_THRESHOLD = 10;

function NavigationDropdown({
  name,
  nodes,
  folder,
  leadCollection,
  pathname,
  onNavigate,
}: NavigationProps & {
  name: string;
  nodes: CollectionNode[];
  folder?: boolean;
  leadCollection?: NavigableCollection;
}) {
  const copy = useUiCopy();
  const { settings } = useNavigationSettings();

  const navigating = useRef(false);
  const entries = flattenCollections(nodes);
  const active = entries.some(({ collection }) =>
    isCollectionPath(pathname, collection.name),
  );
  const triggerIcon =
    !folder && leadCollection ? (
      <CollectionIcon
        collection={leadCollection}
        customIcons={settings.collectionIcons}
        iconStyle={settings.iconStyle}
        aria-hidden="true"
        className="size-4 shrink-0"
      />
    ) : (
      <Folder
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    );

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            tooltip={name}
            isActive={active}
            aria-label={copy("Открыть группу {{value0}}", { value0: name })}
          >
            {triggerIcon}
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          align="start"
          sideOffset={8}
          className="max-h-[70dvh] w-64 overflow-y-auto rounded-xl p-1.5"
          onCloseAutoFocus={(event) => {
            if (navigating.current) {
              event.preventDefault();
              navigating.current = false;
            }
          }}
        >
          <div className="flex items-center gap-2 px-2 py-2 text-sm font-medium">
            {triggerIcon}
            <span className="truncate">{name}</span>
          </div>
          <DropdownMenuSeparator />
          {entries.map(({ collection, depth }) => {
            const selected = isCollectionPath(pathname, collection.name);
            return (
              <DropdownMenuItem
                key={collection.name}
                asChild
                onSelect={() => {
                  navigating.current = true;
                }}
                className={
                  selected ? "bg-accent text-accent-foreground" : undefined
                }
              >
                <Link
                  href={`/items/${encodeURIComponent(collection.name)}`}
                  onClick={onNavigate}
                  style={{ paddingLeft: 8 + Math.min(depth, 6) * 12 }}
                  aria-current={selected ? "page" : undefined}
                >
                  <CollectionIcon
                    collection={collection}
                    customIcons={settings.collectionIcons}
                    iconStyle={settings.iconStyle}
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate">
                    {collection.displayName || collection.name}
                  </span>
                </Link>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function CollectionNavItem({
  node,
  nested = false,
  defaultExpanded = true,
  pathname,
  onNavigate,
}: NavigationProps & {
  node: CollectionNode;
  nested?: boolean;
  defaultExpanded?: boolean;
}) {
  const copy = useUiCopy();
  const { settings } = useNavigationSettings();

  const { collection, children } = node;
  const name = collection.displayName || collection.name;
  const active = isCollectionPath(pathname, collection.name);
  const childActive = flattenCollections(children).some(({ collection: c }) =>
    isCollectionPath(pathname, c.name),
  );
  const [open, setOpen] = useState(defaultExpanded || active || childActive);
  const isOpen = open || childActive;

  const Item = nested ? SidebarMenuSubItem : SidebarMenuItem;
  const link = (
    <Link
      href={`/items/${encodeURIComponent(collection.name)}`}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
    >
      <CollectionIcon
        collection={collection}
        customIcons={settings.collectionIcons}
        iconStyle={settings.iconStyle}
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0 transition-colors",
          settings.iconStyle === "mono" &&
            (active ? "text-foreground" : "text-muted-foreground"),
        )}
      />
      <span>{name}</span>
    </Link>
  );
  return (
    <Collapsible.Root
      asChild
      open={isOpen}
      onOpenChange={setOpen}
    >
      <Item>
        {nested ? (
          <SidebarMenuSubButton
            asChild
            isActive={active}
            className={children.length ? "pr-7" : undefined}
          >
            {link}
          </SidebarMenuSubButton>
        ) : (
          <SidebarMenuButton
            asChild
            isActive={active}
            tooltip={name}
            className={children.length ? "pr-7" : undefined}
          >
            {link}
          </SidebarMenuButton>
        )}
        {children.length > 0 && (
          <>
            <Collapsible.Trigger asChild>
              <SidebarMenuAction
                aria-label={copy("Вложенные коллекции {{value0}}", {
                  value0: name,
                })}
              >
                <ChevronRight
                  className={
                    isOpen
                      ? "rotate-90 transition-transform"
                      : "transition-transform"
                  }
                />
              </SidebarMenuAction>
            </Collapsible.Trigger>
            <Collapsible.Content>
              <SidebarMenuSub className="mr-0 ml-3 px-1">
                {children.map((child) => (
                  <CollectionNavItem
                    key={child.collection.name}
                    node={child}
                    nested
                    defaultExpanded={defaultExpanded}
                    pathname={pathname}
                    onNavigate={onNavigate}
                  />
                ))}
              </SidebarMenuSub>
            </Collapsible.Content>
          </>
        )}
      </Item>
    </Collapsible.Root>
  );
}

function FolderNavItem({
  name,
  nodes,
  defaultExpanded,
  forceExpanded,
  pathname,
  onNavigate,
}: NavigationProps & {
  name: string;
  nodes: CollectionNode[];
  defaultExpanded: boolean;
  forceExpanded?: boolean;
}) {
  const entries = flattenCollections(nodes);
  const containsActive = entries.some(({ collection }) =>
    isCollectionPath(pathname, collection.name),
  );
  const [open, setOpen] = useState(defaultExpanded || containsActive);
  const isOpen = Boolean(forceExpanded) || open || containsActive;

  return (
    <Collapsible.Root
      asChild
      open={isOpen}
      onOpenChange={setOpen}
    >
      <SidebarMenuItem>
        <Collapsible.Trigger asChild>
          <SidebarMenuButton
            tooltip={name}
            isActive={containsActive && !isOpen}
          >
            <Folder
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 transition-colors",
                containsActive ? "text-foreground" : "text-muted-foreground",
              )}
            />
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
              {entries.length}
            </span>
            <ChevronRight
              className={cn(
                "size-3.5 text-muted-foreground transition-transform",
                isOpen && "rotate-90",
              )}
            />
          </SidebarMenuButton>
        </Collapsible.Trigger>
        <Collapsible.Content>
          <SidebarMenuSub className="mr-0 ml-3 px-1">
            {nodes.map((node) => (
              <CollectionNavItem
                key={node.collection.name}
                node={node}
                nested
                defaultExpanded={defaultExpanded}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ))}
          </SidebarMenuSub>
        </Collapsible.Content>
      </SidebarMenuItem>
    </Collapsible.Root>
  );
}

export function CollectionNavigation({
  collections,
  folders,
  pathname,
  onNavigate,
}: NavigationProps & {
  collections: NavigableCollection[];
  folders: CollectionFolder[];
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const { isMobile, state } = useSidebar();
  const { settings } = useNavigationSettings();
  const [filter, setFilter] = useState("");
  const trimmedFilter = filter.trim().toLocaleLowerCase();

  const filteredCollections = useMemo(() => {
    if (!trimmedFilter) return collections;
    return collections.filter(
      (collection) =>
        collection.name.toLocaleLowerCase().includes(trimmedFilter) ||
        (collection.displayName ?? "")
          .toLocaleLowerCase()
          .includes(trimmedFilter),
    );
  }, [collections, trimmedFilter]);

  const tree = useMemo(
    () => collectionTree(filteredCollections),
    [filteredCollections],
  );
  const defaultExpanded = collections.length <= COMPACT_FOLDER_THRESHOLD;

  const rootNodes = useMemo(
    () =>
      tree.filter(
        ({ collection }) =>
          !collection.folderId ||
          !folders.some((folder) => folder.id === collection.folderId),
      ),
    [tree, folders],
  );

  // In icon-collapsed floating sidebar (`collapsible="icon"`), render distinct semantic icons
  // directly for each top-level folder and collection so the collapsed dock is scannable.
  if (!isMobile && state === "collapsed") {
    return (
      <SidebarMenu>
        {folders.map((folder) => {
          const nodes = tree.filter(
            ({ collection }) => collection.folderId === folder.id,
          );
          return nodes.length ? (
            <NavigationDropdown
              key={folder.id}
              name={folder.name}
              nodes={nodes}
              folder
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ) : null;
        })}
        {rootNodes.map((node) => {
          const name = node.collection.displayName || node.collection.name;
          if (node.children.length > 0) {
            return (
              <NavigationDropdown
                key={node.collection.name}
                name={name}
                nodes={[node]}
                leadCollection={node.collection}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            );
          }
          const active = isCollectionPath(pathname, node.collection.name);
          return (
            <SidebarMenuItem key={node.collection.name}>
              <SidebarMenuButton
                asChild
                isActive={active}
                tooltip={name}
              >
                <Link
                  href={`/items/${encodeURIComponent(node.collection.name)}`}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                >
                  <CollectionIcon
                    collection={node.collection}
                    customIcons={settings.collectionIcons}
                    iconStyle={settings.iconStyle}
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      settings.iconStyle === "mono" &&
                        (active ? "text-foreground" : "text-muted-foreground"),
                    )}
                  />
                  <span>{name}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    );
  }

  return (
    <div className="space-y-1.5">
      {collections.length > COMPACT_FOLDER_THRESHOLD && (
        <div className="relative px-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label={copy("Найти коллекцию")}
            placeholder={
              locale === "ru" ? "Фильтр таблиц…" : "Filter collections…"
            }
            className="h-7 w-full rounded-lg border border-sidebar-border bg-background/70 pl-7 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          />
          {filter && (
            <button
              type="button"
              aria-label={locale === "ru" ? "Очистить фильтр" : "Clear filter"}
              onClick={() => setFilter("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X
                className="size-3"
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      )}

      {filteredCollections.length === 0 ? (
        <p className="px-2 py-2 text-xs text-muted-foreground">
          {copy("Ничего не найдено")}
        </p>
      ) : (
        <SidebarMenu>
          {folders.map((folder) => {
            const nodes = tree.filter(
              ({ collection }) => collection.folderId === folder.id,
            );
            return nodes.length ? (
              <FolderNavItem
                key={folder.id}
                name={folder.name}
                nodes={nodes}
                defaultExpanded={defaultExpanded}
                forceExpanded={Boolean(trimmedFilter)}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ) : null;
          })}
          {rootNodes.map((node) => (
            <CollectionNavItem
              key={node.collection.name}
              node={node}
              defaultExpanded={defaultExpanded || Boolean(trimmedFilter)}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ))}
        </SidebarMenu>
      )}
    </div>
  );
}
