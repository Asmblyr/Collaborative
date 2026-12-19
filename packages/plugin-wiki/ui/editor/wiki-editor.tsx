"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { PluginRequest } from "@asmblyr-collaborative/kit/ui";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Plus,
  Quote,
  Redo,
  Strikethrough,
  Undo,
  Unlink,
} from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import {
  markdownToTiptapDoc,
  sanitizeLinkHref,
  tiptapDocToMarkdown,
} from "../../shared/markdown.ts";
import type { WikiCollectionMeta } from "../api/wiki.ts";
import {
  WikiCallout,
  WikiKpiBlock,
  WikiMermaidBlock,
  WikiTableBlock,
} from "./extensions.ts";
import { WikiEditorRuntimeContext } from "./runtime-context.ts";
import {
  filterSlashCommands,
  SlashCommandMenu,
  WIKI_SLASH_COMMANDS,
  type WikiSlashCommand,
} from "./slash-menu.tsx";

const EDITOR_PROSE_CLASS = [
  "min-h-[420px] px-1 py-2 text-[15px] leading-7 text-foreground outline-none",
  "[&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:tracking-tight",
  "[&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_p]:my-2",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6",
  "[&_li]:my-0.5",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.875em]",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:bg-muted/60 [&_pre]:p-3.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_hr]:my-6 [&_hr]:border-border",
].join(" ");

interface SlashState {
  open: boolean;
  query: string;
  range: { from: number; to: number };
  position: { top: number; left: number };
  selectedIndex: number;
}

const CLOSED_SLASH: SlashState = {
  open: false,
  query: "",
  range: { from: 0, to: 0 },
  position: { top: 0, left: 0 },
  selectedIndex: 0,
};

function detectSlashTrigger(
  editor: Editor,
  container: HTMLElement | null,
): Omit<SlashState, "selectedIndex"> | null {
  const { selection } = editor.state;
  if (!selection.empty) {
    return null;
  }
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.name === "codeBlock") {
    return null;
  }
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\n", " ");
  const match = /(?:^|\s)\/([^\s/]{0,24})$/.exec(textBefore);
  if (!match) {
    return null;
  }
  const query = match[1];
  const from = selection.from - query.length - 1;
  const to = selection.from;
  let position = { top: 40, left: 8 };
  if (container) {
    const coords = editor.view.coordsAtPos(selection.from);
    const rect = container.getBoundingClientRect();
    position = {
      top: Math.max(0, coords.bottom - rect.top + 6),
      left: Math.min(
        Math.max(0, coords.left - rect.left),
        Math.max(0, rect.width - 296),
      ),
    };
  }
  return { open: true, query, range: { from, to }, position };
}

export function WikiEditor({
  request,
  collections,
  value,
  editable,
  onChange,
}: {
  request: PluginRequest;
  collections: WikiCollectionMeta[];
  value: string;
  editable: boolean;
  onChange: (nextMarkdown: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const slashRef = useRef<SlashState>(CLOSED_SLASH);

  const [, setTick] = useState(0);
  const [slash, setSlash] = useState<SlashState>(CLOSED_SLASH);
  const [insertOpen, setInsertOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");

  slashRef.current = slash;

  const filteredCommands = useMemo(
    () => (slash.open ? filterSlashCommands(slash.query) : []),
    [slash.open, slash.query],
  );
  const filteredRef = useRef<WikiSlashCommand[]>(filteredCommands);
  filteredRef.current = filteredCommands;

  const runSlashCommand = useCallback(
    (editorInstance: Editor, command: WikiSlashCommand) => {
      const current = slashRef.current;
      command.run(editorInstance, current.open ? current.range : undefined);
      setSlash(CLOSED_SLASH);
      setInsertOpen(false);
    },
    [],
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { protocols: ["http", "https"], openOnClick: !editable },
      }),
      WikiCallout,
      WikiTableBlock,
      WikiKpiBlock,
      WikiMermaidBlock,
    ],
    immediatelyRender: false,
    content: markdownToTiptapDoc(value),
    editable,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Содержимое страницы Вики",
        class: EDITOR_PROSE_CLASS,
      },
      handleKeyDown: (_view, event) => {
        const current = slashRef.current;
        if (!current.open) {
          return false;
        }
        const commands = filteredRef.current;
        if (event.key === "Escape") {
          event.preventDefault();
          setSlash(CLOSED_SLASH);
          return true;
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setSlash((prev) => ({
            ...prev,
            selectedIndex:
              commands.length > 0
                ? (prev.selectedIndex + 1) % commands.length
                : 0,
          }));
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setSlash((prev) => ({
            ...prev,
            selectedIndex:
              commands.length > 0
                ? (prev.selectedIndex - 1 + commands.length) % commands.length
                : 0,
          }));
          return true;
        }
        if (event.key === "Enter" && commands.length > 0 && editorRef.current) {
          event.preventDefault();
          const chosen = commands[current.selectedIndex] ?? commands[0];
          runSlashCommand(editorRef.current, chosen);
          return true;
        }
        return false;
      },
    },
    onTransaction: ({ editor: instance }) => {
      setTick((count) => count + 1);
      if (!instance.isEditable) {
        if (slashRef.current.open) {
          setSlash(CLOSED_SLASH);
        }
        return;
      }
      const detected = detectSlashTrigger(instance, containerRef.current);
      if (!detected) {
        if (slashRef.current.open) {
          setSlash(CLOSED_SLASH);
        }
        return;
      }
      setSlash((prev) => ({
        ...detected,
        selectedIndex:
          prev.open && prev.query === detected.query ? prev.selectedIndex : 0,
      }));
    },
    onUpdate: ({ editor: instance }) => {
      const nextMd = tiptapDocToMarkdown(instance.getJSON());
      lastEmittedRef.current = nextMd;
      onChange(nextMd);
    },
  });

  editorRef.current = editor;

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    if (value === lastEmittedRef.current) {
      return;
    }
    lastEmittedRef.current = value;
    editor.commands.setContent(markdownToTiptapDoc(value), {
      emitUpdate: false,
    });
  }, [editor, value]);

  function applyLink() {
    if (!editor) {
      return;
    }
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      setLinkError("");
      return;
    }
    const safeHref = sanitizeLinkHref(trimmed);
    if (!safeHref) {
      setLinkError("Укажите ссылку https://, http:// или относительный путь.");
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: safeHref })
      .run();
    setLinkOpen(false);
    setLinkError("");
  }

  const runtime = useMemo(
    () => ({ request, collections, editable }),
    [request, collections, editable],
  );

  const controls = [
    {
      label: "Заголовок 1",
      icon: Heading1,
      active: Boolean(editor?.isActive("heading", { level: 1 })),
      disabled: false,
      run: () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      label: "Заголовок 2",
      icon: Heading2,
      active: Boolean(editor?.isActive("heading", { level: 2 })),
      disabled: false,
      run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "Заголовок 3",
      icon: Heading3,
      active: Boolean(editor?.isActive("heading", { level: 3 })),
      disabled: false,
      run: () => editor?.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      label: "Жирный",
      icon: Bold,
      active: Boolean(editor?.isActive("bold")),
      disabled: false,
      run: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: "Курсив",
      icon: Italic,
      active: Boolean(editor?.isActive("italic")),
      disabled: false,
      run: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: "Зачёркнутый",
      icon: Strikethrough,
      active: Boolean(editor?.isActive("strike")),
      disabled: false,
      run: () => editor?.chain().focus().toggleStrike().run(),
    },
    {
      label: "Код",
      icon: Code,
      active: Boolean(editor?.isActive("code")),
      disabled: false,
      run: () => editor?.chain().focus().toggleCode().run(),
    },
    {
      label: "Ссылка",
      icon: Link2,
      active: Boolean(editor?.isActive("link")) || linkOpen,
      disabled: false,
      run: () => {
        setLinkUrl(String(editor?.getAttributes("link").href ?? ""));
        setLinkError("");
        setLinkOpen((prev) => !prev);
      },
    },
    {
      label: "Список",
      icon: List,
      active: Boolean(editor?.isActive("bulletList")),
      disabled: false,
      run: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      label: "Нумерованный список",
      icon: ListOrdered,
      active: Boolean(editor?.isActive("orderedList")),
      disabled: false,
      run: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      label: "Цитата",
      icon: Quote,
      active: Boolean(editor?.isActive("blockquote")),
      disabled: false,
      run: () => editor?.chain().focus().toggleBlockquote().run(),
    },
    {
      label: "Отменить",
      icon: Undo,
      active: false,
      disabled: !editor?.can().undo(),
      run: () => editor?.chain().focus().undo().run(),
    },
    {
      label: "Повторить",
      icon: Redo,
      active: false,
      disabled: !editor?.can().redo(),
      run: () => editor?.chain().focus().redo().run(),
    },
  ];

  return (
    <WikiEditorRuntimeContext.Provider value={runtime}>
      <div
        ref={containerRef}
        className="relative"
      >
        {editable && (
          <div className="sticky top-0 z-10 mb-3 rounded-xl border bg-background/95 p-1.5 backdrop-blur-xs">
            <div
              role="toolbar"
              aria-label="Форматирование страницы"
              className="flex flex-wrap items-center gap-0.5"
            >
              {controls.map((control) => (
                <Button
                  key={control.label}
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={control.active}
                  aria-label={control.label}
                  title={control.label}
                  disabled={!editor || control.disabled}
                  className={
                    control.active ? "bg-accent text-accent-foreground" : ""
                  }
                  onClick={control.run}
                >
                  <control.icon className="size-4" />
                </Button>
              ))}
              <div className="mx-1 h-5 w-px bg-border" />
              <div className="relative">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 px-2.5 text-xs"
                  onClick={() => setInsertOpen((prev) => !prev)}
                >
                  <Plus className="size-3.5" />
                  Блок
                </Button>
                {insertOpen && editor && (
                  <div className="absolute left-0 top-9 z-30 w-72 rounded-xl border bg-popover p-1.5 shadow-lg">
                    {WIKI_SLASH_COMMANDS.filter(
                      (cmd) => cmd.group === "data" || cmd.id === "callout",
                    ).map((command) => {
                      const Icon = command.icon;
                      return (
                        <button
                          key={command.id}
                          type="button"
                          onClick={() => runSlashCommand(editor, command)}
                          className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent"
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
                )}
              </div>
              <span className="ml-auto hidden pr-2 text-[11px] text-muted-foreground sm:inline">
                Введите <kbd className="rounded border px-1 font-mono">/</kbd>{" "}
                для вставки блока
              </span>
            </div>
            {linkOpen && (
              <div className="mt-1.5 space-y-1.5 border-t pt-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Input
                    value={linkUrl}
                    placeholder="https://example.com или /items/..."
                    className="h-8 min-w-52 flex-1 text-xs"
                    onChange={(event) => {
                      setLinkUrl(event.target.value);
                      setLinkError("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        applyLink();
                      } else if (event.key === "Escape") {
                        setLinkOpen(false);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={applyLink}
                  >
                    Применить
                  </Button>
                  {editor?.isActive("link") && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      title="Убрать ссылку"
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .extendMarkRange("link")
                          .unsetLink()
                          .run();
                        setLinkOpen(false);
                      }}
                    >
                      <Unlink className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={() => setLinkOpen(false)}
                  >
                    Отмена
                  </Button>
                </div>
                {linkError && (
                  <p className="text-xs text-destructive">{linkError}</p>
                )}
              </div>
            )}
          </div>
        )}

        <EditorContent editor={editor} />

        {editable && slash.open && editor && (
          <SlashCommandMenu
            commands={filteredCommands}
            selectedIndex={slash.selectedIndex}
            position={slash.position}
            onSelect={(command) => runSlashCommand(editor, command)}
          />
        )}
      </div>
    </WikiEditorRuntimeContext.Provider>
  );
}
