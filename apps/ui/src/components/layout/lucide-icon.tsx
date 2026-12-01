"use client";

import { createElement } from "react";
import type { LucideIcon, LucideProps } from "lucide-react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  AppWindow,
  Archive,
  BarChart2,
  BarChart3,
  Bell,
  Blocks,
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
  Database,
  Eye,
  FileCode,
  FileText,
  Files,
  Filter,
  Flag,
  Flame,
  Folder,
  Gauge,
  GitBranch,
  Globe,
  Grid2x2,
  HardDrive,
  HeartPulse,
  Home,
  Inbox,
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
  RefreshCw,
  Rocket,
  Route,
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
  Users,
  Wallet,
  Webhook,
  Workflow,
  Wrench,
  Zap,
} from "lucide-react";

const ICON_REGISTRY: Readonly<Record<string, LucideIcon>> = {
  Activity,
  AlertCircle,
  AlertTriangle,
  AppWindow,
  Archive,
  BarChart2,
  BarChart3,
  Bell,
  Blocks,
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
  Database,
  Eye,
  FileCode,
  FileText,
  Files,
  Filter,
  Flag,
  Flame,
  Folder,
  Gauge,
  GitBranch,
  Globe,
  Grid2x2,
  HardDrive,
  HeartPulse,
  Home,
  Inbox,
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
  RefreshCw,
  Rocket,
  Route,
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
  Users,
  Wallet,
  Webhook,
  Workflow,
  Wrench,
  Zap,
};

const NORMALIZED_REGISTRY: Readonly<Record<string, LucideIcon>> =
  Object.fromEntries(
    Object.entries(ICON_REGISTRY).map(([name, icon]) => [
      name.toLowerCase(),
      icon,
    ]),
  );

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

/**
 * Pick a distinct icon for a data collection using optional explicit icon metadata,
 * collection type/mode cues, or clean Table2 default.
 */
export function resolveCollectionIcon(collection: {
  name: string;
  icon?: string | null;
  sourceKind?: "table" | "materialized-view";
  mode?: "multiple" | "single";
  system?: boolean;
  profileExtension?: boolean;
}): LucideIcon {
  if (collection.icon) {
    return resolveLucideIcon(collection.icon, Table2);
  }
  if (collection.sourceKind === "materialized-view") {
    return Eye;
  }
  if (collection.mode === "single") {
    return FileText;
  }
  if (collection.profileExtension || collection.system) {
    return Users;
  }
  return Table2;
}

export function CollectionIcon({
  collection,
  ...props
}: LucideProps & {
  collection: {
    name: string;
    icon?: string | null;
    sourceKind?: "table" | "materialized-view";
    mode?: "multiple" | "single";
    system?: boolean;
    profileExtension?: boolean;
  };
}) {
  return createElement(resolveCollectionIcon(collection), props);
}
