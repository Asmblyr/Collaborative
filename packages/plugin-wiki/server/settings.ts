import { defineSettings } from "@asmblyr-collaborative/kit";

export default defineSettings({
  title: "Вики",
  description:
    "База знаний с пространствами, историей версий и живыми блоками данных из коллекций.",
  fields: {
    maxContentChars: {
      type: "number",
      label: "Максимальный размер страницы (символов)",
      description: "Ограничение на объём Markdown-документа одной страницы.",
      default: 200000,
      min: 1000,
      max: 500000,
      integer: true,
    },
    maxRevisionsPerPage: {
      type: "number",
      label: "Глубина истории ревизий",
      description: "Сколько последних версий хранить для каждой страницы Вики.",
      default: 50,
      min: 5,
      max: 200,
      integer: true,
    },
    maxBlockRows: {
      type: "number",
      label: "Максимум строк в блоке таблицы",
      description:
        "Верхний предел количества записей, загружаемых встроенным табличным блоком.",
      default: 50,
      min: 1,
      max: 100,
      integer: true,
    },
  },
});
