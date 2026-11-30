import { defineSettings } from "@asmblyr-collaborative/kit";

export const trackerSettings = defineSettings({
  title: "Яндекс Трекер",
  description:
    "Подключение организации Яндекс Трекера, сервисный ключ (IAM/OAuth) и матрица прав доступа к очередям.",
  fields: {
    orgType: {
      type: "select",
      label: "Тип организации",
      description:
        "Выберите Yandex Cloud (X-Cloud-Org-ID) или Яндекс 360 (X-Org-ID).",
      default: "cloud",
      options: [
        { value: "cloud", label: "Yandex Cloud (X-Cloud-Org-ID)" },
        { value: "yandex360", label: "Яндекс 360 (X-Org-ID)" },
      ],
    },
    orgId: {
      type: "string",
      label: "ID организации",
      description: "Идентификатор организации из настроек Яндекс Трекера.",
      default: "",
      maxLength: 128,
    },
    authMode: {
      type: "select",
      label: "Способ авторизации",
      description:
        "JSON-ключ сервисного аккаунта Yandex Cloud (IAM) или OAuth-токен.",
      default: "yc_service_account",
      options: [
        { value: "yc_service_account", label: "Yandex Cloud JSON-ключ (IAM)" },
        { value: "oauth", label: "OAuth-токен" },
      ],
    },
    credentials: {
      type: "secret",
      label: "Ключ доступа (секрет)",
      description:
        "JSON-ключ сервисного аккаунта Yandex Cloud или OAuth-токен. Хранится в зашифрованном виде.",
      maxLength: 8192,
    },
    defaultTag: {
      type: "string",
      label: "Системный тег задач",
      description:
        "Автоматически добавляется ко всем задачам, созданным через Collaborative.",
      default: "collaborative",
      maxLength: 64,
    },
    queueRules: {
      type: "json",
      label: "Правила очередей (JSON)",
      description:
        "Allowlist очередей, режимы видимости и привязка политик Collaborative.",
      default: "[]",
      maxLength: 32000,
    },
  },
});

export default trackerSettings;
