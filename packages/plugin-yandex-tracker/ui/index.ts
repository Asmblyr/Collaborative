"use client";

import { defineUiPlugin } from "@asmblyr-collaborative/kit/ui";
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
