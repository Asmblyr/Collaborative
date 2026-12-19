import { defineCollection } from "@asmblyr-collaborative/kit";

export default defineCollection({
  name: "revisions",
  mode: "multiple",
  primaryKey: { name: "id", type: "uuid" },
  timestamps: { createdAt: true, updatedAt: false },
  presentation: {
    displayName: "Ревизии Вики",
    hidden: true,
  },
  fields: {
    page_id: {
      type: "uuid",
      required: true,
      nullable: false,
      presentation: { label: "Страница" },
    },
    space_id: {
      type: "uuid",
      required: true,
      nullable: false,
      presentation: { label: "Пространство" },
    },
    version: {
      type: "integer",
      required: true,
      nullable: false,
      presentation: { label: "Версия" },
    },
    title: {
      type: "text",
      required: true,
      nullable: false,
      searchable: false,
      presentation: { label: "Заголовок" },
    },
    status: {
      type: "text",
      required: true,
      nullable: false,
      searchable: false,
      presentation: { label: "Статус" },
    },
    content_md: {
      type: "text",
      required: false,
      nullable: false,
      defaultValue: "",
      searchable: false,
      presentation: { label: "Содержимое (Markdown)" },
    },
    summary: {
      type: "text",
      required: false,
      nullable: false,
      defaultValue: "",
      searchable: false,
      presentation: { label: "Описание изменения" },
    },
    author_id: {
      type: "uuid",
      required: false,
      nullable: true,
      presentation: { label: "Автор" },
    },
    author_name: {
      type: "text",
      required: false,
      nullable: true,
      searchable: false,
      presentation: { label: "Имя автора" },
    },
  },
});
