<a id="общие-компоненты-ui"></a>

# Shared UI components

<!-- languages -->

[English](UI.md) · [Русский](UI.ru.md)

<!-- /languages -->

[Field editors](FIELDS.md) use these same components and host theme.

Kit owns shared shadcn sources under src/ui. Admin and plugins import one implementation. Components need no PluginUiProvider; ordinary props, events, refs, asChild, and shadcn variants work directly.

```tsx
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import { Checkbox } from "@asmblyr-collaborative/kit/ui/checkbox";
import { Switch } from "@asmblyr-collaborative/kit/ui/switch";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@asmblyr-collaborative/kit/ui/card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@asmblyr-collaborative/kit/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@asmblyr-collaborative/kit/ui/select";
```

`buttonVariants` from kit/ui/button and `badgeVariants` from kit/ui/badge style links and other elements. `kit/ui` contains plugin registration/UI contracts. Never import the server root into browsers. React/ReactDOM are compatible peer dependencies shared with the host. Server consumers need not import UI.

<a id="стили-и-сборка"></a>

## Styles and build

The host uses Tailwind 4, shadcn animations, and shared theme variables. Global CSS already imports:

```css
@import "@asmblyr-collaborative/kit/ui/styles.css";
```

This entry points Tailwind at built package components. Plugins need not repeat it; generated plugin-ui.css includes their own classes. Colors, radii, and light/dark themes belong to the host.

After Kit changes run pnpm --filter @asmblyr-collaborative/kit build. Pnpm dev/build also builds Kit first.

<a id="выпадающие-списки-внутри-нативного-dialog"></a>

## Dropdowns inside native dialogs

Radix portals must stay inside the dialog to appear above its backdrop. Pass container={dialogElement} to SelectContent or use the shared kit/ui/portal-container context:

```tsx
<PortalContainerContext.Provider value={dialogElement}>
  {children}
</PortalContainerContext.Provider>
```

SelectContent uses an explicit container or inherited context. Admin popovers share it. No container is needed outside dialogs.

<a id="инструменты-страницы-плагина"></a>

## Plugin page toolkit

Pages, overlays and feedback share the host look and semantic status tokens:

```tsx
import { StatusBadge } from "@asmblyr-collaborative/kit/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetBody,
} from "@asmblyr-collaborative/kit/ui/sheet";
import {
  Dialog,
  AlertDialog,
  useConfirm,
} from "@asmblyr-collaborative/kit/ui/dialog";
import { useToast } from "@asmblyr-collaborative/kit/ui/toast";
import { Tooltip } from "@asmblyr-collaborative/kit/ui/tooltip";
import { Skeleton } from "@asmblyr-collaborative/kit/ui/skeleton";
import { CopyButton } from "@asmblyr-collaborative/kit/ui/copy-button";
import { EmptyState } from "@asmblyr-collaborative/kit/ui/empty-state";
import {
  usePluginRouter,
  PluginLink,
} from "@asmblyr-collaborative/kit/ui/router";

function Incidents() {
  const router = usePluginRouter();
  const confirm = useConfirm();
  const { toast } = useToast();
  const tab = router.searchParams.get("tab") ?? "open";
  async function pause() {
    const { confirmed, reason } = await confirm.withReason({
      title: "Pause route?",
      tone: "danger",
      reason: { required: true },
    });
    if (confirmed)
      toast({ title: "Route paused", description: reason, tone: "ok" });
  }
  return (
    <>
      <StatusBadge tone="warn">Degraded</StatusBadge>
      <button onClick={pause}>Pause</button>
      <button onClick={() => router.setSearchParams({ tab: "closed" })}>
        {tab}
      </button>
      <PluginLink href={router.linkToCollection("orders", "42")}>
        Order 42
      </PluginLink>
    </>
  );
}
```

- `StatusBadge` tones are `neutral`, `ok`, `warn`, `crit` and `info`. They read host `--status-*` tokens (`-fg`, `-bg`, `-border`) and fall back to built-in colors.
- `Sheet` (alias `Drawer`) traps focus, closes on Escape or backdrop click, locks body scroll and uses the portal container context. `SheetHeader` is sticky.
- `useConfirm()` returns a promise; `confirm.withReason()` also collects a reason. `useToast()` shows non-blocking notifications.
- `usePluginRouter()` reads and patches the query string, navigates without reloads and builds links to collections (`/items/<collection>/<id>`) and plugin pages (`/extensions/<namespace>/<page>`) that keep `?workspace`.

The host mounts `PluginRouterProvider`, `ToastProvider` and `ConfirmProvider` around plugin pages. Outside them the hooks degrade gracefully: history API navigation, a cancellable `asmblyr:plugin-toast` window event and native `confirm`/`prompt`.

Page definitions accept optional navigation metadata; existing plugins need no changes:

```ts
defineUiPlugin({
  pages: [
    {
      id: "health",
      title: "Health",
      component: HealthPage,
      icon: "Activity", // Lucide icon name
      group: "monitoring",
      workspace: "operations",
      order: 10,
      description: "Live service health",
      badge: { endpoint: "/alerts/count", pollIntervalMs: 30_000 }, // GET → { count, tone?, label? }
    },
  ],
});
```

<a id="изменение-и-добавление-компонентов"></a>

## Changing or adding components

Change shared Button, Input, Textarea, Select, Checkbox, Switch, Label, Badge, Card, Tabs, Sheet, Dialog, Tooltip, Toast, Skeleton, CopyButton, EmptyState, and the plugin router in Kit. Keep "use client" on interactive modules and check native-dialog behavior. Button/buttonVariants, Badge/badgeVariants, and Card remain usable from server components.

Apps/ui/components.json still manages other local components. Do not run shadcn add --overwrite for components already moved to Kit: it creates duplicates. When moving another component, add an explicit Kit export, move dependencies, and replace consumer imports. Kit imports must not depend on @/ aliases or admin files.
