"use client";

import type { Editor } from "@tiptap/react";
import {
  Code2,
  Gauge,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Info,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
} from "lucide-react";

export interface WikiSlashCommand {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  group: "text" | "data";
  icon: typeof Heading1;
  run: (editor: Editor, range?: { from: number; to: number }) => void;
}

function clearRange(editor: Editor, range?: { from: number; to: number }) {
  const chain = editor.chain().focus();
  return range ? chain.deleteRange(range) : chain;
}

export const WIKI_SLASH_COMMANDS: WikiSlashCommand[] = [
  {
    id: "table",
    label: "Таблица из коллекции",
    description: "Живая таблица записей с фильтром и ссылками",
    keywords: ["table", "таблица", "данные", "коллекция", "data"],
    group: "data",
    icon: Table2,
    run: (editor, range) => {
      clearRange(editor, range)
        .insertContent({
          type: "asmblyrTable",
          attrs: { config: { collection: "", limit: 20, direction: "desc" } },
        })
        .run();
    },
  },
  {
    id: "kpi",
    label: "KPI-метрика",
    description: "Счётчик записей коллекции по фильтру",
    keywords: ["kpi", "метрика", "счетчик", "число", "count"],
    group: "data",
    icon: Gauge,
    run: (editor, range) => {
      clearRange(editor, range)
        .insertContent({
          type: "asmblyrKpi",
          attrs: { config: { title: "Метрика", collection: "", tone: "info" } },
        })
        .run();
    },
  },
  {
    id: "mermaid",
    label: "Диаграмма Mermaid",
    description: "Схема, граф или поток процессов",
    keywords: ["mermaid", "диаграмма", "схема", "chart", "graph"],
    group: "data",
    icon: GitBranch,
    run: (editor, range) => {
      clearRange(editor, range)
        .insertContent({
          type: "mermaidBlock",
          attrs: { code: "flowchart LR\n  A[Старт] --> B[Результат]" },
        })
        .run();
    },
  },
  {
    id: "h1",
    label: "Заголовок 1",
    description: "Крупный заголовок раздела",
    keywords: ["h1", "heading", "заголовок"],
    group: "text",
    icon: Heading1,
    run: (editor, range) => {
      clearRange(editor, range).setHeading({ level: 1 }).run();
    },
  },
  {
    id: "h2",
    label: "Заголовок 2",
    description: "Подзаголовок второго уровня",
    keywords: ["h2", "heading", "заголовок"],
    group: "text",
    icon: Heading2,
    run: (editor, range) => {
      clearRange(editor, range).setHeading({ level: 2 }).run();
    },
  },
  {
    id: "h3",
    label: "Заголовок 3",
    description: "Компактный подзаголовок",
    keywords: ["h3", "heading", "заголовок"],
    group: "text",
    icon: Heading3,
    run: (editor, range) => {
      clearRange(editor, range).setHeading({ level: 3 }).run();
    },
  },
  {
    id: "callout",
    label: "Выноска (Callout)",
    description: "Блок заметки, совета или предупреждения",
    keywords: ["callout", "note", "выноска", "заметка", "важно"],
    group: "text",
    icon: Info,
    run: (editor, range) => {
      clearRange(editor, range)
        .insertContent({
          type: "wikiCallout",
          attrs: { tone: "info" },
          content: [{ type: "paragraph" }],
        })
        .run();
    },
  },
  {
    id: "bullet",
    label: "Маркированный список",
    description: "Простой список с буллитами",
    keywords: ["list", "bullet", "список"],
    group: "text",
    icon: List,
    run: (editor, range) => {
      clearRange(editor, range).toggleBulletList().run();
    },
  },
  {
    id: "ordered",
    label: "Нумерованный список",
    description: "Пошаговый список с номерами",
    keywords: ["ordered", "number", "нумерованный", "шаги"],
    group: "text",
    icon: ListOrdered,
    run: (editor, range) => {
      clearRange(editor, range).toggleOrderedList().run();
    },
  },
  {
    id: "quote",
    label: "Цитата",
    description: "Выделенный фрагмент цитирования",
    keywords: ["quote", "цитата"],
    group: "text",
    icon: Quote,
    run: (editor, range) => {
      clearRange(editor, range).toggleBlockquote().run();
    },
  },
  {
    id: "code",
    label: "Блок кода",
    description: "Фрагмент кода или команды",
    keywords: ["code", "код", "snippet"],
    group: "text",
    icon: Code2,
    run: (editor, range) => {
      clearRange(editor, range).toggleCodeBlock().run();
    },
  },
  {
    id: "divider",
    label: "Разделитель",
    description: "Горизонтальная линия между секциями",
    keywords: ["hr", "divider", "line", "линия", "разделитель"],
    group: "text",
    icon: Minus,
    run: (editor, range) => {
      clearRange(editor, range).setHorizontalRule().run();
    },
  },
];

export function filterSlashCommands(query: string): WikiSlashCommand[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return WIKI_SLASH_COMMANDS;
  }
  return WIKI_SLASH_COMMANDS.filter((command) => {
    if (command.label.toLowerCase().includes(normalized)) {
      return true;
    }
    if (command.description.toLowerCase().includes(normalized)) {
      return true;
    }
    return command.keywords.some((kw) => kw.includes(normalized));
  });
}

export function SlashCommandMenu({
  commands,
  selectedIndex,
  position,
  onSelect,
}: {
  commands: WikiSlashCommand[];
  selectedIndex: number;
  position: { top: number; left: number };
  onSelect: (command: WikiSlashCommand) => void;
}) {
  if (commands.length === 0) {
    return (
      <div
        style={{ top: position.top, left: position.left }}
        className="absolute z-30 w-72 rounded-xl border bg-popover p-3 text-xs text-muted-foreground shadow-lg"
      >
        Команды не найдены
      </div>
    );
  }
  return (
    <div
      style={{ top: position.top, left: position.left }}
      role="listbox"
      aria-label="Команды вставки блока"
      className="absolute z-30 max-h-80 w-72 overflow-y-auto rounded-xl border bg-popover p-1.5 shadow-lg"
    >
      {commands.map((command, index) => {
        const Icon = command.icon;
        const active = index === selectedIndex;
        return (
          <button
            key={command.id}
            type="button"
            role="option"
            aria-selected={active}
            onMouseDown={(event) => {
              event.preventDefault();
              onSelect(command);
            }}
            className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
              active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
            }`}
          >
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border bg-background text-primary">
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium">
                {command.label}
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">
                {command.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
