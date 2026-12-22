<a id="shared-ui-components"></a>

# Общие компоненты UI

<!-- languages -->

[English](UI.md) · [Русский](UI.ru.md)

<!-- /languages -->

Регистрация собственных редакторов полей и их настроек описана в
[FIELDS.md](FIELDS.ru.md). Они используют эти же компоненты и тему хоста.

Kit содержит исходники общих shadcn-компонентов в `src/ui`. Админка и плагины
импортируют одну реализацию. Компоненты работают без `PluginUiProvider`;
обычные props, события, ref, `asChild` и варианты shadcn доступны напрямую.

```tsx
import { Button } from "@asmblyr/quorum-kit/ui/button";
import { Input } from "@asmblyr/quorum-kit/ui/input";
import { Textarea } from "@asmblyr/quorum-kit/ui/textarea";
import { Checkbox } from "@asmblyr/quorum-kit/ui/checkbox";
import { Switch } from "@asmblyr/quorum-kit/ui/switch";
import { Label } from "@asmblyr/quorum-kit/ui/label";
import { Badge } from "@asmblyr/quorum-kit/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@asmblyr/quorum-kit/ui/card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@asmblyr/quorum-kit/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@asmblyr/quorum-kit/ui/select";
```

`buttonVariants` экспортируется из `@asmblyr/quorum-kit/ui/button`, а `badgeVariants` — из `@asmblyr/quorum-kit/ui/badge` для ссылок и других
элементов, которым нужен стиль кнопки или плашки. `@asmblyr/quorum-kit/ui` содержит регистрацию
плагина и контракты его UI. Серверный entry `@asmblyr/quorum-kit` в браузер не импортируется.
React и ReactDOM — совместимые peer dependencies: плагины используют экземпляры
хоста. Серверные потребители Kit не обязаны импортировать UI.

<a id="styles-and-build"></a>

## Стили и сборка

Хост использует Tailwind 4, анимации shadcn и общие переменные темы. В его глобальном
CSS уже подключено:

```css
@import "@asmblyr/quorum-kit/ui/styles.css";
```

Этот entry указывает Tailwind на собранные компоненты внутри пакета, поэтому их
классы доступны и из установленного пакета. Плагину повторять импорт не нужно;
его собственные классы хост сканирует через сгенерированный `plugin-ui.css`.
Цвета, радиусы и светлая/тёмная тема принадлежат хосту.

После изменения Kit выполните из корня `pnpm --filter @asmblyr/quorum-kit build`.
`pnpm dev` и `pnpm build` также собирают Kit перед приложениями.

<a id="dropdowns-inside-native-dialogs"></a>

## Выпадающие списки внутри нативного dialog

Radix-портал должен находиться в том же диалоге, чтобы не попасть под его backdrop.
В `SelectContent` можно передать `container={dialogElement}`. Для вложенных контролов
есть общий контекст из `@asmblyr/quorum-kit/ui/portal-container`:

```tsx
<PortalContainerContext.Provider value={dialogElement}>
  {children}
</PortalContainerContext.Provider>
```

`SelectContent` использует явно указанный контейнер или унаследованный контекст.
Popover админки использует этот же контекст. За пределами диалога контейнер не нужен.

<a id="plugin-page-toolkit"></a>

## Инструменты страницы плагина

Страницы, оверлеи и уведомления используют оформление хоста и семантические токены статусов:

```tsx
import { StatusBadge } from "@asmblyr/quorum-kit/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetBody,
} from "@asmblyr/quorum-kit/ui/sheet";
import { Dialog, AlertDialog, useConfirm } from "@asmblyr/quorum-kit/ui/dialog";
import { useToast } from "@asmblyr/quorum-kit/ui/toast";
import { Tooltip } from "@asmblyr/quorum-kit/ui/tooltip";
import { Skeleton } from "@asmblyr/quorum-kit/ui/skeleton";
import { CopyButton } from "@asmblyr/quorum-kit/ui/copy-button";
import { EmptyState } from "@asmblyr/quorum-kit/ui/empty-state";
import { usePluginRouter, PluginLink } from "@asmblyr/quorum-kit/ui/router";

function Incidents() {
  const router = usePluginRouter();
  const confirm = useConfirm();
  const { toast } = useToast();
  const tab = router.searchParams.get("tab") ?? "open";
  async function pause() {
    const { confirmed, reason } = await confirm.withReason({
      title: "Приостановить маршрут?",
      tone: "danger",
      reason: { required: true },
    });
    if (confirmed)
      toast({
        title: "Маршрут приостановлен",
        description: reason,
        tone: "ok",
      });
  }
  return (
    <>
      <StatusBadge tone="warn">Деградация</StatusBadge>
      <button onClick={pause}>Пауза</button>
      <button onClick={() => router.setSearchParams({ tab: "closed" })}>
        {tab}
      </button>
      <PluginLink href={router.linkToCollection("orders", "42")}>
        Заказ 42
      </PluginLink>
    </>
  );
}
```

- Тона `StatusBadge`: `neutral`, `ok`, `warn`, `crit` и `info`. Цвета берутся из токенов хоста `--status-*` (`-fg`, `-bg`, `-border`), при их отсутствии используются встроенные.
- `Sheet` (псевдоним `Drawer`) удерживает фокус, закрывается по Escape и клику по фону, блокирует прокрутку страницы и учитывает контекст portal-контейнера. `SheetHeader` закреплён сверху.
- `useConfirm()` возвращает promise; `confirm.withReason()` дополнительно запрашивает причину. `useToast()` показывает неблокирующие уведомления.
- `usePluginRouter()` читает и изменяет query-строку, переходит без перезагрузки и строит ссылки на коллекции (`/items/<collection>/<id>`) и страницы плагинов (`/extensions/<namespace>/<page>`) с сохранением `?workspace`.

Хост оборачивает страницы плагинов в `PluginRouterProvider`, `ToastProvider` и `ConfirmProvider`. Без них хуки продолжают работать: переходы через History API, отменяемое событие `asmblyr:plugin-toast` на `window` и нативные `confirm`/`prompt`.

Описание страницы принимает необязательные метаданные навигации; существующим плагинам ничего менять не нужно:

```ts
defineUiPlugin({
  pages: [
    {
      id: "health",
      title: "Состояние",
      component: HealthPage,
      icon: "Activity", // имя иконки Lucide
      group: "monitoring",
      workspace: "operations",
      order: 10,
      description: "Состояние сервисов в реальном времени",
      badge: { endpoint: "/alerts/count", pollIntervalMs: 30_000 }, // GET → { count, tone?, label? }
    },
  ],
});
```

<a id="changing-or-adding-components"></a>

## Изменение и добавление компонентов

Общие Button, Input, Textarea, Select, Checkbox, Switch, Label, Badge, Card, Tabs, Sheet, Dialog, Tooltip, Toast, Skeleton, CopyButton, EmptyState и роутер плагинов меняются в Kit.
Сохраняйте `"use client"` на интерактивных модулях и проверяйте компоненты внутри
нативного диалога. Button/`buttonVariants`, Badge/`badgeVariants` и Card остаются доступными серверным компонентам.

`apps/ui/components.json` пока обслуживает остальные локальные компоненты админки.
Не запускайте `shadcn add --overwrite` для уже перенесённых компонентов в `apps/ui`:
это создаст вторую реализацию. При переносе следующего компонента добавьте явный
export в Kit, перенесите необходимые зависимости и замените импорты потребителей.
Импорты внутри Kit не должны зависеть от `@/` или файлов админки.
