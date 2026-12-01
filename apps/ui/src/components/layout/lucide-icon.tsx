"use client";

import { createElement, type CSSProperties } from "react";
import type { CollectionIconStyle } from "@asmblyr-collaborative/contracts";
import type { LucideIcon, LucideProps } from "lucide-react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  AppWindow,
  Archive,
  Award,
  BarChart2,
  BarChart3,
  Bell,
  Blocks,
  Bookmark,
  BookOpen,
  Bot,
  Box,
  Briefcase,
  Bug,
  Building2,
  Cable,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  Code2,
  Compass,
  Cpu,
  CreditCard,
  Crosshair,
  Database,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  Files,
  Filter,
  Flag,
  Flame,
  Folder,
  FolderTree,
  Gauge,
  GitBranch,
  Globe,
  Grid2x2,
  HardDrive,
  Hash,
  HeartPulse,
  Home,
  Image,
  Inbox,
  Kanban,
  KeyRound,
  Layers,
  Layers3,
  LayoutDashboard,
  LayoutGrid,
  LineChart,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Map,
  MapPin,
  Megaphone,
  MessageSquare,
  Monitor,
  Network,
  Package,
  PanelsTopLeft,
  PieChart,
  Plug,
  Puzzle,
  Radar,
  Radio,
  Receipt,
  RefreshCw,
  Rocket,
  Route,
  Scale,
  ScrollText,
  Search,
  Server,
  Settings,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Table2,
  Tag,
  Tags,
  Target,
  Terminal,
  Ticket,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Webhook,
  Workflow,
  Wrench,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_REGISTRY: Readonly<Record<string, LucideIcon>> = {
  Activity,
  AlertCircle,
  AlertTriangle,
  AppWindow,
  Archive,
  Award,
  BarChart2,
  BarChart3,
  Bell,
  Blocks,
  Bookmark,
  BookOpen,
  Bot,
  Box,
  Briefcase,
  Bug,
  Building2,
  Cable,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  Code2,
  Compass,
  Cpu,
  CreditCard,
  Crosshair,
  Database,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  Files,
  Filter,
  Flag,
  Flame,
  Folder,
  FolderTree,
  Gauge,
  GitBranch,
  Globe,
  Grid2x2,
  HardDrive,
  Hash,
  HeartPulse,
  Home,
  Image,
  Inbox,
  Kanban,
  KeyRound,
  Layers,
  Layers3,
  LayoutDashboard,
  LayoutGrid,
  LineChart,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Map,
  MapPin,
  Megaphone,
  MessageSquare,
  Monitor,
  Network,
  Package,
  PanelsTopLeft,
  PieChart,
  Plug,
  Puzzle,
  Radar,
  Radio,
  Receipt,
  RefreshCw,
  Rocket,
  Route,
  Scale,
  ScrollText,
  Search,
  Server,
  Settings,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Table2,
  Tag,
  Tags,
  Target,
  Terminal,
  Ticket,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Webhook,
  Workflow,
  Wrench,
  Zap,
};

export const CURATED_ICON_NAMES: readonly string[] = [
  "Table2",
  "Database",
  "Store",
  "ShoppingBag",
  "ShoppingCart",
  "Package",
  "Box",
  "Tag",
  "Tags",
  "FolderTree",
  "Search",
  "Users",
  "UserCheck",
  "Building2",
  "Briefcase",
  "Globe",
  "MapPin",
  "Map",
  "Sparkles",
  "Bot",
  "Layers",
  "MessageSquare",
  "Sliders",
  "Megaphone",
  "Image",
  "LayoutGrid",
  "LayoutDashboard",
  "Radar",
  "Activity",
  "Shield",
  "ShieldCheck",
  "Network",
  "Route",
  "KeyRound",
  "Lock",
  "CreditCard",
  "Wallet",
  "Receipt",
  "ClipboardList",
  "Kanban",
  "Ticket",
  "Calendar",
  "BarChart3",
  "LineChart",
  "Terminal",
  "Code2",
  "FileText",
  "Smartphone",
  "Truck",
  "Workflow",
  "Webhook",
  "Puzzle",
];

const NORMALIZED_REGISTRY: Readonly<Record<string, LucideIcon>> =
  Object.fromEntries(
    Object.entries(ICON_REGISTRY).map(([name, icon]) => [
      name.toLowerCase(),
      icon,
    ]),
  );

export type SemanticTint =
  | "emerald"
  | "violet"
  | "sky"
  | "amber"
  | "rose"
  | "zinc";

const ALL_TINTS: readonly SemanticTint[] = [
  "emerald",
  "violet",
  "sky",
  "amber",
  "rose",
  "zinc",
];

export interface ResolvedVisual {
  readonly iconName: string;
  readonly Icon: LucideIcon;
  readonly tint: SemanticTint;
}

export interface CollectionVisualInput {
  name: string;
  displayName?: string | null;
  icon?: string | null;
  sourceKind?: "table" | "materialized-view";
  mode?: "multiple" | "single";
  system?: boolean;
  profileExtension?: boolean;
}

/**
 * Resolve a Lucide icon component by PascalCase, kebab-case, or snake_case name.
 * Falls back safely to `fallback` (default `Puzzle`) when unknown or omitted.
 */
export function resolveLucideIcon(
  name: string | null | undefined,
  fallback: LucideIcon = Puzzle,
): LucideIcon {
  if (!name) {
    return fallback;
  }
  const direct = ICON_REGISTRY[name];
  if (direct) {
    return direct;
  }
  const normalized = name.replace(/[-_\s]+/g, "").toLowerCase();
  return NORMALIZED_REGISTRY[normalized] ?? fallback;
}

export function DynamicLucideIcon({
  name,
  fallback = Puzzle,
  ...props
}: LucideProps & {
  name?: string | null;
  fallback?: LucideIcon;
}) {
  return createElement(resolveLucideIcon(name, fallback), props);
}

interface SemanticRule {
  readonly test: (text: string) => boolean;
  readonly iconName: string;
  readonly tint: SemanticTint;
}

function hasAny(text: string, words: readonly string[]): boolean {
  return words.some((word) => text.includes(word));
}

const COLLECTION_SEMANTIC_RULES: readonly SemanticRule[] = [
  // Specific junction / sub-entity rules first so composite slugs get distinct icons
  {
    test: (t) =>
      hasAny(t, ["prompt", "промпт"]) &&
      hasAny(t, ["setting", "config", "настройк"]),
    iconName: "Sliders",
    tint: "violet",
  },
  {
    test: (t) =>
      hasAny(t, ["prompt", "промпт"]) &&
      hasAny(t, ["client", "customer", "клиент"]),
    iconName: "MessageSquare",
    tint: "violet",
  },
  {
    test: (t) =>
      hasAny(t, ["prompt", "промпт"]) &&
      hasAny(t, ["shop", "store", "витрин", "площадк"]),
    iconName: "Layers",
    tint: "violet",
  },
  {
    test: (t) =>
      hasAny(t, [
        "setting",
        "config",
        "preference",
        "rule",
        "настройк",
        "правил",
      ]),
    iconName: "SlidersHorizontal",
    tint: "zinc",
  },
  {
    test: (t) =>
      hasAny(t, [
        "prompt",
        "neuro",
        "llm",
        "ai_",
        "ai ",
        "нейро",
        "промпт",
        "ии",
      ]),
    iconName: "Sparkles",
    tint: "violet",
  },
  {
    test: (t) =>
      hasAny(t, [
        "account",
        "credential",
        "token",
        "secret",
        "auth",
        "аккаунт",
        "ключ",
        "доступ",
      ]),
    iconName: "KeyRound",
    tint: "zinc",
  },
  {
    test: (t) =>
      hasAny(t, ["address", "location", "branch", "адрес", "филиал"]),
    iconName: "MapPin",
    tint: "emerald",
  },
  {
    test: (t) =>
      hasAny(t, [
        "seller",
        "vendor",
        "merchant",
        "supplier",
        "продавец",
        "продавц",
        "поставщик",
      ]),
    iconName: "UserCheck",
    tint: "emerald",
  },
  {
    test: (t) =>
      hasAny(t, [
        "sku",
        "product",
        "good",
        "catalog",
        "inventory",
        "товар",
        "каталог",
        "позиц",
      ]),
    iconName: "Package",
    tint: "emerald",
  },
  {
    test: (t) => hasAny(t, ["search", "query", "keyword", "поиск", "запрос"]),
    iconName: "Search",
    tint: "sky",
  },
  {
    test: (t) =>
      hasAny(t, ["brand", "alias", "tag", "label", "бренд", "тег", "метк"]),
    iconName: "Tag",
    tint: "sky",
  },
  {
    test: (t) =>
      hasAny(t, [
        "categor",
        "rubric",
        "taxonomy",
        "section",
        "категор",
        "рубрик",
      ]),
    iconName: "FolderTree",
    tint: "sky",
  },
  {
    test: (t) => hasAny(t, ["ad_slot", "slot", "слот"]),
    iconName: "LayoutGrid",
    tint: "rose",
  },
  {
    test: (t) =>
      hasAny(t, [
        "ad_page",
        "creative",
        "banner",
        "креатив",
        "баннер",
        "страниц",
      ]),
    iconName: "Image",
    tint: "rose",
  },
  {
    test: (t) =>
      hasAny(t, [
        "ad_format",
        "ad_",
        "campaign",
        "promo",
        "marketing",
        "реклам",
        "формат",
        "кампан",
        "промо",
      ]),
    iconName: "Megaphone",
    tint: "rose",
  },
  {
    test: (t) =>
      hasAny(t, [
        "proxy",
        "network",
        "gateway",
        "webhook",
        "route",
        "прокси",
        "маршрут",
        "шлюз",
      ]),
    iconName: "Network",
    tint: "sky",
  },
  {
    test: (t) =>
      hasAny(t, [
        "scope",
        "scrape",
        "crawl",
        "monitor",
        "stream",
        "pipeline",
        "контур",
        "сбор",
        "монитор",
      ]),
    iconName: "Radar",
    tint: "emerald",
  },
  {
    test: (t) => hasAny(t, ["retail", "chain", "торгов", "сет"]),
    iconName: "ShoppingBag",
    tint: "emerald",
  },
  {
    test: (t) =>
      hasAny(t, [
        "shop",
        "store",
        "marketplace",
        "showcase",
        "площадк",
        "витрин",
        "магазин",
      ]),
    iconName: "Store",
    tint: "emerald",
  },
  {
    test: (t) =>
      hasAny(t, ["manager", "team", "owner", "assignee", "команд", "менеджер"]),
    iconName: "UserCheck",
    tint: "amber",
  },
  {
    test: (t) =>
      hasAny(t, [
        "client",
        "customer",
        "contact",
        "lead",
        "user",
        "member",
        "people",
        "person",
        "клиент",
        "контакт",
        "пользовател",
      ]),
    iconName: "Users",
    tint: "amber",
  },
  {
    test: (t) =>
      hasAny(t, [
        "department",
        "company",
        "org",
        "division",
        "office",
        "департамент",
        "отдел",
        "компан",
        "организац",
      ]),
    iconName: "Building2",
    tint: "zinc",
  },
  {
    test: (t) => hasAny(t, ["countr", "world", "locale", "стран"]),
    iconName: "Globe",
    tint: "zinc",
  },
  {
    test: (t) =>
      hasAny(t, ["region", "city", "geo", "zone", "регион", "город", "гео"]),
    iconName: "Map",
    tint: "zinc",
  },
  {
    test: (t) =>
      hasAny(t, [
        "order",
        "invoice",
        "payment",
        "billing",
        "price",
        "tariff",
        "budget",
        "deal",
        "заказ",
        "счет",
        "счёт",
        "платеж",
        "платёж",
        "цен",
        "тариф",
        "сделк",
      ]),
    iconName: "CreditCard",
    tint: "amber",
  },
  {
    test: (t) =>
      hasAny(t, [
        "task",
        "ticket",
        "issue",
        "project",
        "sprint",
        "задач",
        "тикет",
        "проект",
      ]),
    iconName: "ClipboardList",
    tint: "sky",
  },
  {
    test: (t) =>
      hasAny(t, ["sim", "phone", "device", "mobile", "телефон", "устройств"]),
    iconName: "Smartphone",
    tint: "zinc",
  },
  {
    test: (t) =>
      hasAny(t, ["delivery", "ship", "logistic", "доставк", "логист"]),
    iconName: "Truck",
    tint: "emerald",
  },
  {
    test: (t) =>
      hasAny(t, [
        "metric",
        "report",
        "stat",
        "analytics",
        "log",
        "audit",
        "метрик",
        "отчет",
        "отчёт",
        "лог",
        "аудит",
      ]),
    iconName: "BarChart3",
    tint: "sky",
  },
  {
    test: (t) =>
      hasAny(t, [
        "file",
        "media",
        "asset",
        "document",
        "файл",
        "медиа",
        "документ",
      ]),
    iconName: "FileText",
    tint: "zinc",
  },
];

function tintFromIconName(iconName: string): SemanticTint {
  const n = iconName.toLowerCase();
  if (["sparkles", "bot", "layers", "messagesquare", "cpu"].includes(n)) {
    return "violet";
  }
  if (
    [
      "store",
      "shoppingbag",
      "shoppingcart",
      "package",
      "box",
      "radar",
      "activity",
      "truck",
    ].includes(n)
  ) {
    return "emerald";
  }
  if (["megaphone", "image", "layoutgrid", "flame", "heartpulse"].includes(n)) {
    return "rose";
  }
  if (
    [
      "users",
      "usercheck",
      "creditcard",
      "wallet",
      "receipt",
      "shield",
      "shieldalert",
      "shieldcheck",
      "award",
    ].includes(n)
  ) {
    return "amber";
  }
  if (
    [
      "search",
      "tag",
      "tags",
      "foldertree",
      "network",
      "route",
      "kanban",
      "clipboardlist",
      "barchart3",
      "linechart",
      "eye",
      "terminal",
      "code2",
    ].includes(n)
  ) {
    return "sky";
  }
  return "zinc";
}

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Resolve a distinct semantic icon + soft tint for any collection.
 * Order: admin override -> explicit collection metadata -> generic semantic inference -> fallback.
 */
export function resolveCollectionVisual(
  collection: CollectionVisualInput,
  customIcons?: Readonly<Record<string, string>>,
): ResolvedVisual {
  const explicitName =
    customIcons?.[collection.name]?.trim() || collection.icon?.trim();
  if (explicitName) {
    return {
      iconName: explicitName,
      Icon: resolveLucideIcon(explicitName, Table2),
      tint: tintFromIconName(explicitName),
    };
  }

  const normalized =
    `${collection.name} ${collection.displayName ?? ""}`.toLocaleLowerCase();
  for (const rule of COLLECTION_SEMANTIC_RULES) {
    if (rule.test(normalized)) {
      return {
        iconName: rule.iconName,
        Icon: resolveLucideIcon(rule.iconName, Table2),
        tint: rule.tint,
      };
    }
  }

  if (collection.sourceKind === "materialized-view") {
    return { iconName: "Eye", Icon: Eye, tint: "sky" };
  }
  if (collection.mode === "single") {
    return { iconName: "FileText", Icon: FileText, tint: "zinc" };
  }
  if (collection.profileExtension || collection.system) {
    return { iconName: "Users", Icon: Users, tint: "amber" };
  }

  return { iconName: "Table2", Icon: Table2, tint: "zinc" };
}

/**
 * Resolve a soft semantic tint for an extension app page based on its icon or namespace.
 */
export function resolveAppTint(page: {
  icon?: string | null;
  namespace?: string;
  id?: string;
}): SemanticTint {
  if (page.icon) {
    const inferred = tintFromIconName(page.icon);
    if (inferred !== "zinc") return inferred;
  }
  const seed = `${page.namespace ?? ""}/${page.id ?? ""}`;
  return ALL_TINTS[stableHash(seed) % (ALL_TINTS.length - 1)] ?? "sky";
}

export function tintTileStyle(
  tint: SemanticTint,
  iconStyle: CollectionIconStyle = "tinted",
): CSSProperties {
  if (iconStyle === "mono") {
    return {
      backgroundColor: "var(--tint-zinc-bg)",
      color: "var(--tint-zinc-fg)",
      borderColor: "var(--tint-zinc-border)",
    };
  }
  return {
    backgroundColor: `var(--tint-${tint}-bg)`,
    color: `var(--tint-${tint}-fg)`,
    borderColor: `var(--tint-${tint}-border)`,
  };
}

export function tintIconStyle(
  tint: SemanticTint,
  iconStyle: CollectionIconStyle = "tinted",
): CSSProperties | undefined {
  if (iconStyle === "mono" || tint === "zinc") {
    return undefined;
  }
  return { color: `var(--tint-${tint}-fg)` };
}

/**
 * Pick a distinct icon for a data collection using optional explicit icon metadata,
 * generic semantic cues, collection type/mode cues, or clean Table2 default.
 */
export function resolveCollectionIcon(
  collection: CollectionVisualInput,
  customIcons?: Readonly<Record<string, string>>,
): LucideIcon {
  return resolveCollectionVisual(collection, customIcons).Icon;
}

export function CollectionIcon({
  collection,
  customIcons,
  iconStyle = "tinted",
  style,
  ...props
}: LucideProps & {
  collection: CollectionVisualInput;
  customIcons?: Readonly<Record<string, string>>;
  iconStyle?: CollectionIconStyle;
}) {
  const { Icon, tint } = resolveCollectionVisual(collection, customIcons);
  const tintColor = tintIconStyle(tint, iconStyle);
  return createElement(Icon, {
    ...props,
    style: tintColor ? { ...tintColor, ...style } : style,
  });
}

export function CollectionIconBadge({
  collection,
  customIcons,
  iconStyle = "tinted",
  size = "md",
  className,
}: {
  collection: CollectionVisualInput;
  customIcons?: Readonly<Record<string, string>>;
  iconStyle?: CollectionIconStyle;
  size?: "sm" | "md";
  className?: string;
}) {
  const { Icon, tint } = resolveCollectionVisual(collection, customIcons);
  return (
    <span
      style={tintTileStyle(tint, iconStyle)}
      className={cn(
        "flex shrink-0 items-center justify-center border",
        size === "sm" ? "size-7 rounded-lg" : "size-10 rounded-xl",
        className,
      )}
    >
      {createElement(Icon, {
        "aria-hidden": "true",
        className: size === "sm" ? "size-3.5" : "size-[18px]",
      })}
    </span>
  );
}

export function AppIconBadge({
  icon,
  namespace,
  id,
  iconStyle = "tinted",
  size = "md",
  className,
}: {
  icon?: string | null;
  namespace?: string;
  id?: string;
  iconStyle?: CollectionIconStyle;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const tint = resolveAppTint({ icon, namespace, id });
  const Icon = resolveLucideIcon(icon, Puzzle);
  return (
    <span
      style={tintTileStyle(tint, iconStyle)}
      className={cn(
        "flex shrink-0 items-center justify-center border",
        size === "xs"
          ? "size-6 rounded-md"
          : size === "sm"
            ? "size-7 rounded-lg"
            : "size-10 rounded-xl",
        className,
      )}
    >
      {createElement(Icon, {
        "aria-hidden": "true",
        className:
          size === "xs"
            ? "size-3.5"
            : size === "sm"
              ? "size-3.5"
              : "size-[18px]",
      })}
    </span>
  );
}
