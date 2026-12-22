"use client";

import { defineUiPlugin } from "@asmblyr/quorum-kit/ui";
import { CalculatorPage } from "./pages/calculator-page.tsx";

export default defineUiPlugin({
  pages: [{ id: "home", title: "Калькулятор", component: CalculatorPage }],
});
