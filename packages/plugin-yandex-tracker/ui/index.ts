"use client";

import { defineUiPlugin } from "@asmblyr/quorum-kit/ui";
import { TrackerSettingsPage } from "./pages/tracker-settings.tsx";

export default defineUiPlugin({
  pages: [
    {
      id: "settings",
      title: "Яндекс Трекер",
      component: TrackerSettingsPage,
    },
  ],
});
