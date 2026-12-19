"use client";

import { defineUiPlugin } from "@asmblyr-collaborative/kit/ui";
import { WikiWorkspacePage } from "./pages/wiki-workspace.tsx";

export default defineUiPlugin({
  pages: [
    {
      id: "home",
      title: "Вики",
      titleKey: "nav.title",
      icon: "BookOpen",
      order: 20,
      description: "База знаний с живыми данными из коллекций",
      component: WikiWorkspacePage,
    },
  ],
});
