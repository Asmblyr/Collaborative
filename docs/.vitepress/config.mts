import { defineConfig } from "vitepress";
import { navigation } from "./navigation";

const SITE_URL = "https://quorum.asmblyr.io";
const SOCIAL_IMAGE = `${SITE_URL}/assets/brand/quorum-social.png`;

export default defineConfig({
  lang: "en-US",
  title: "Quorum",
  description:
    "Self-hosted Airtable alternative on PostgreSQL — live collaboration, field-level RBAC, OIDC IdP, AI assistant with MCP, and typed SDK by Asmblyr.",
  srcExclude: ["public/**"],
  cleanUrls: true,
  lastUpdated: true,
  sitemap: {
    hostname: SITE_URL,
  },
  head: [
    [
      "link",
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/assets/brand/quorum-symbol-dark.svg",
      },
    ],
    ["meta", { name: "theme-color", content: "#2447F9" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: "Quorum by Asmblyr" }],
    [
      "meta",
      {
        property: "og:title",
        content: "Quorum — Self-hosted Airtable alternative on PostgreSQL",
      },
    ],
    [
      "meta",
      {
        property: "og:description",
        content:
          "Real-time collaboration with field-level locks, granular RBAC, built-in OIDC IdP, AI assistant with MCP, and TypeScript SDK.",
      },
    ],
    ["meta", { property: "og:url", content: SITE_URL }],
    ["meta", { property: "og:image", content: SOCIAL_IMAGE }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ["meta", { name: "twitter:image", content: SOCIAL_IMAGE }],
  ],
  locales: {
    root: {
      label: "English",
      lang: "en-US",
      themeConfig: {
        ...navigation("en"),
        footer: {
          message: "Released under the MIT License.",
          copyright: "Built by Asmblyr · PostgreSQL-first workspace",
        },
      },
    },
    ru: {
      label: "Русский",
      lang: "ru-RU",
      description:
        "Открытая self-hosted альтернатива Airtable на PostgreSQL от Asmblyr — живая совместная работа, RBAC до поля, OIDC IdP, ИИ-ассистент с MCP и TypeScript SDK.",
      themeConfig: {
        ...navigation("ru"),
        footer: {
          message: "Распространяется под лицензией MIT.",
          copyright: "Проект Asmblyr · Open-source на PostgreSQL",
        },
        outline: { label: "На этой странице" },
        docFooter: { prev: "Предыдущая страница", next: "Следующая страница" },
        sidebarMenuLabel: "Разделы",
        returnToTopLabel: "Наверх",
        skipToContentLabel: "К содержимому",
        darkModeSwitchLabel: "Тема",
        lightModeSwitchTitle: "Светлая тема",
        darkModeSwitchTitle: "Тёмная тема",
        langMenuLabel: "Выбрать язык",
        lastUpdated: { text: "Обновлено" },
        notFound: {
          title: "Страница не найдена",
          quote:
            "Проверьте адрес или откройте главную страницу документации Quorum.",
          linkLabel: "На главную",
          linkText: "На главную",
        },
      },
    },
  },
  themeConfig: {
    siteTitle: "Quorum",
    logo: {
      light: "/assets/brand/quorum-symbol.svg",
      dark: "/assets/brand/quorum-symbol-dark.svg",
      alt: "Quorum",
    },
    socialLinks: [
      { icon: "github", link: "https://github.com/Asmblyr/quorum" },
    ],
    search: {
      provider: "local",
      options: {
        locales: {
          ru: {
            translations: {
              button: {
                buttonText: "Поиск",
                buttonAriaLabel: "Поиск по документации",
              },
              modal: {
                displayDetails: "Показать подробности",
                resetButtonTitle: "Очистить поиск",
                backButtonTitle: "Закрыть поиск",
                noResultsText: "Ничего не найдено",
                footer: {
                  selectText: "выбрать",
                  selectKeyAriaLabel: "Enter",
                  navigateText: "перейти",
                  navigateUpKeyAriaLabel: "Стрелка вверх",
                  navigateDownKeyAriaLabel: "Стрелка вниз",
                  closeText: "закрыть",
                  closeKeyAriaLabel: "Escape",
                },
              },
            },
          },
        },
      },
    },
  },
});
