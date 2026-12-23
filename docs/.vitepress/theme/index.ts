import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import ProductShowcase from "./ProductShowcase.vue";
import "./style.css";

const theme: Theme = {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("ProductShowcase", ProductShowcase);
  },
};

export default theme;
