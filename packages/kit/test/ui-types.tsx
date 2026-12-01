import { defineUiPlugin, type PluginPageDefinition } from "../src/ui.js";
import { usePluginRouter, type PluginRouterContext } from "../src/ui/router.js";
import { useToast, type ToastApi } from "../src/ui/toast.js";
import {
  useConfirm,
  type ConfirmFunction,
  type ConfirmResult,
} from "../src/ui/dialog.js";
import { StatusBadge } from "../src/ui/badge.js";

const component = () => null;

export const legacyPage: PluginPageDefinition = {
  id: "home",
  title: "Home",
  component,
};

export const plugin = defineUiPlugin({
  pages: [
    legacyPage,
    {
      id: "ops",
      title: "Operations",
      component,
      icon: "Activity",
      group: "monitoring",
      workspace: "operations",
      order: 1,
      description: "Overview",
      badge: { endpoint: "/count", pollIntervalMs: 15_000 },
    },
  ],
});

export const invalidBadge: PluginPageDefinition = {
  ...legacyPage,
  // @ts-expect-error Badge endpoints are required.
  badge: { pollIntervalMs: 1000 },
};

export function useTypedHooks() {
  const router: PluginRouterContext = usePluginRouter();
  const href: string = router.linkToPlugin("ops", "logs", { level: "error" });
  router.setSearchParams((current) => ({ page: current.get("page") ?? 1 }));
  // @ts-expect-error Search param values must be serializable.
  router.setSearchParams({ when: new Date() });
  const toast: ToastApi = useToast();
  const id: string = toast.toast({ title: "Saved", tone: "ok" });
  // @ts-expect-error Toast tones are semantic.
  toast.toast({ title: "Saved", tone: "success" });
  const confirm: ConfirmFunction = useConfirm();
  const ok: Promise<boolean> = confirm({ title: "Delete?", tone: "danger" });
  const result: Promise<ConfirmResult> = confirm.withReason({
    title: "Pause?",
    reason: { required: true },
  });
  return { href, id, ok, result };
}

export const badge = <StatusBadge tone="warn">Degraded</StatusBadge>;
// @ts-expect-error Status badge tones are semantic.
export const badTone = <StatusBadge tone="danger">Bad</StatusBadge>;
