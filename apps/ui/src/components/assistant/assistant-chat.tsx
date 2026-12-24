"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Info,
  Paperclip,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@asmblyr/quorum-kit/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import type { AssistantMessage, ComposerAttachment } from "./assistant-types";
import type { PageContext } from "./assistant-context-types";
import { AssistantWelcome } from "./assistant-welcome";
import { AssistantMessageContent } from "./assistant-message-content";
import { AssistantFilterProposal } from "./assistant-filter-proposal";
import type {
  AssistantAttachmentsStatus,
  AssistantProgress as Progress,
  AssistantSkillSummary,
  AssistantTurnSummary,
} from "@asmblyr/quorum-contracts";
import {
  AssistantComposerAttachments,
  AssistantMessageAttachments,
} from "./assistant-attachments-view";
import { normalizePastedFile } from "./assistant-attachments-client";
import { AssistantLiveStatus, AssistantProgress } from "./assistant-progress";
import { AssistantSelectionCard } from "./assistant-selection";
import { AssistantPluginResultCard } from "./assistant-plugin-result";
import { AssistantConnectionWrite } from "./assistant-connection-write";
import { AssistantWriteProposal } from "./assistant-write-proposal";
import { AssistantRecordCard } from "./assistant-record-card";
import { AssistantFormCard } from "./assistant-form-card";
import { AssistantUsageSummary } from "./assistant-usage-summary";
import { AssistantScrollOnSend } from "./assistant-scroll-on-send";
import { useUiCopy } from "@/lib/ui-copy";
import { assistantContextBoundaries } from "./assistant-context-state";
import { AssistantContextBoundary } from "./assistant-context-boundary";
import { AssistantCopyAnswer } from "./assistant-copy-answer";
import { AssistantSkillMenu } from "./assistant-skill-menu";
import {
  filterAndGroupSkills,
  parseSlashSkillQuery,
  stripSlashSkillPrefix,
} from "./assistant-skills-state";

export function AssistantChat({
  messages,
  draft,
  pending,
  progress,
  stopping,
  onStop,
  onDraft,
  onSend,
  sendEnabled,
  error,
  errorSummary,
  onRetry,
  onRegenerate,
  maxLength,
  contextControl,
  welcomeContext = null,
  skills = [],
  skillsLoading = false,
  currentCollection = null,
  selectedSkill = null,
  onSelectSkill,
  onSkillMenuOpenChange,
  attachments = [],
  attachmentsStatus,
  onAddAttachments,
  onRemoveAttachment,
  dataEnabled = true,
  availableCollectionsCount,
  canManageCollections = false,
}: {
  messages: AssistantMessage[];
  draft: string;
  pending: boolean;
  progress: Progress | null;
  stopping: boolean;
  onStop: () => void;
  onDraft: (value: string) => void;
  onSend: (value: string) => boolean;
  sendEnabled: boolean;
  error: string | null;
  onRetry?: () => void;
  onRegenerate?: () => void;
  maxLength: number;
  contextControl?: React.ReactNode;
  welcomeContext?: PageContext | null;
  errorSummary?: AssistantTurnSummary;
  skills?: readonly AssistantSkillSummary[];
  skillsLoading?: boolean;
  currentCollection?: string | null;
  selectedSkill?: AssistantSkillSummary | null;
  onSelectSkill?: (skill: AssistantSkillSummary | null) => void;
  onSkillMenuOpenChange?: (open: boolean) => void;
  attachments?: readonly ComposerAttachment[];
  attachmentsStatus?: AssistantAttachmentsStatus;
  onAddAttachments?: (files: readonly File[]) => void;
  onRemoveAttachment?: (localId: string) => void;
  dataEnabled?: boolean;
  availableCollectionsCount?: number;
  canManageCollections?: boolean;
}) {
  const copy = useUiCopy();

  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const skillListboxId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [dismissedSlashDraft, setDismissedSlashDraft] = useState<string | null>(
    null,
  );
  const [activeSkillIndex, setActiveSkillIndex] = useState(0);
  const [draggingFiles, setDraggingFiles] = useState(false);

  const hasReadyAttachments = attachments.some(
    (item) => item.status === "ready",
  );
  const hasUploadingAttachments = attachments.some(
    (item) => item.status === "uploading",
  );
  const canAttachFiles = Boolean(
    onAddAttachments &&
      !pending &&
      sendEnabled &&
      (attachmentsStatus?.enabled ?? true),
  );
  const maxAttachments = attachmentsStatus?.maxPerMessage ?? 4;
  const acceptAttr = attachmentsStatus?.acceptedExtensions.length
    ? attachmentsStatus.acceptedExtensions.join(",")
    : ".png,.jpg,.jpeg,.webp,.gif,.csv,.tsv,.xlsx,.pdf,.docx,.txt,.md,.json,.yaml,.yml,.log,.xml";

  const slashQuery = parseSlashSkillQuery(draft);
  const effectiveDismissed =
    dismissedSlashDraft !== null && dismissedSlashDraft === draft;
  const menuMode: "slash" | "picker" | null = pickerOpen
    ? "picker"
    : slashQuery !== null && !effectiveDismissed
      ? "slash"
      : null;
  const menuOpen = menuMode !== null && !pending && sendEnabled;
  const activeQuery = menuMode === "picker" ? pickerQuery : (slashQuery ?? "");

  const groupedSkills = useMemo(
    () => filterAndGroupSkills(skills, activeQuery, currentCollection),
    [skills, activeQuery, currentCollection],
  );
  const safeActiveIndex =
    groupedSkills.flatSkills.length > 0
      ? Math.min(activeSkillIndex, groupedSkills.flatSkills.length - 1)
      : 0;

  useEffect(() => {
    onSkillMenuOpenChange?.(menuOpen);
    return () => {
      onSkillMenuOpenChange?.(false);
    };
  }, [menuOpen, onSkillMenuOpenChange]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        composerRef.current &&
        event.target instanceof Node &&
        !composerRef.current.contains(event.target)
      ) {
        setPickerOpen(false);
        setPickerQuery("");
        if (slashQuery !== null) {
          setDismissedSlashDraft(draft);
        }
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPickerOpen(false);
        setPickerQuery("");
        if (slashQuery !== null) {
          setDismissedSlashDraft(draft);
        }
        input.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [menuOpen, slashQuery, draft]);

  function closeSkillMenu() {
    setPickerOpen(false);
    setPickerQuery("");
    if (slashQuery !== null) {
      setDismissedSlashDraft(draft);
    }
    input.current?.focus({ preventScroll: true });
  }

  function attachSkill(skill: AssistantSkillSummary) {
    onSelectSkill?.(skill);
    if (draft.startsWith("/")) {
      onDraft(stripSlashSkillPrefix(draft));
    }
    setPickerOpen(false);
    setPickerQuery("");
    setDismissedSlashDraft(null);
    setActiveSkillIndex(0);
    input.current?.focus({ preventScroll: true });
  }

  const conversationMessages = messages.filter(
    (message) => message.id !== "welcome",
  );
  const lastUserMessage = messages.findLast(
    (message) => message.role === "user",
  );
  const contextBoundaries = assistantContextBoundaries(conversationMessages);
  function submit() {
    if (onSend(draft)) {
      onDraft("");
      setPickerOpen(false);
      setPickerQuery("");
      setDismissedSlashDraft(null);
      input.current?.focus({ preventScroll: true });
    }
  }
  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!canAttachFiles || !event.dataTransfer.types.includes("Files")) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!draggingFiles) {
      setDraggingFiles(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setDraggingFiles(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!canAttachFiles) {
      return;
    }
    event.preventDefault();
    setDraggingFiles(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length) {
      onAddAttachments?.(dropped);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (!canAttachFiles) {
      return;
    }
    const pastedFiles: File[] = [];
    const items = event.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file) {
            pastedFiles.push(normalizePastedFile(file, pastedFiles.length));
          }
        }
      }
    }
    if (!pastedFiles.length && event.clipboardData?.files?.length) {
      for (const file of Array.from(event.clipboardData.files)) {
        pastedFiles.push(normalizePastedFile(file, pastedFiles.length));
      }
    }
    if (pastedFiles.length) {
      event.preventDefault();
      onAddAttachments?.(pastedFiles);
    }
  }

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {draggingFiles && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/60 bg-background/90 px-4 text-center backdrop-blur-xs"
        >
          <Upload className="size-6 text-primary" />
          <p className="text-sm font-medium text-foreground">
            {copy("Отпустите файлы, чтобы прикрепить к сообщению")}
          </p>
          <p className="text-xs text-muted-foreground">
            {attachmentsStatus?.storageConfigured === false
              ? copy("CSV, TSV, TXT, MD, JSON, YAML, XML · до 200 КБ")
              : copy("Изображения, CSV/XLSX, PDF, DOCX, текст · до 10 МБ")}
          </p>
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <MessageScrollerProvider autoScroll>
          <AssistantScrollOnSend
            messageId={lastUserMessage?.id}
            pending={pending}
          />
          <MessageScroller>
            <MessageScrollerViewport
              aria-label={copy("Сообщения чата")}
              tabIndex={0}
            >
              <MessageScrollerContent className="gap-4 px-4 pb-5 pt-3">
                {conversationMessages.length === 0 && !pending && (
                  <AssistantWelcome
                    context={welcomeContext}
                    skills={skills}
                    dataEnabled={dataEnabled}
                    availableCollectionsCount={availableCollectionsCount}
                    canManageCollections={canManageCollections}
                    onPrompt={(prompt) => {
                      onDraft(prompt);
                      input.current?.focus({ preventScroll: true });
                    }}
                    onSkillExample={(skill, prompt) => {
                      onSelectSkill?.(skill);
                      onDraft(prompt);
                      setPickerOpen(false);
                      setPickerQuery("");
                      setDismissedSlashDraft(null);
                      input.current?.focus({ preventScroll: true });
                    }}
                  />
                )}
                {conversationMessages.map((message, index) => {
                  const isLastMessage =
                    index === conversationMessages.length - 1;
                  const isWorkingMessage =
                    message.role === "assistant" &&
                    Boolean(message.streaming && pending);
                  const trimmedContent = message.content.trim();
                  const redundantStatusBubble =
                    message.role === "assistant" &&
                    ((Boolean(message.cancelled) &&
                      trimmedContent === copy("Запрос остановлен.")) ||
                      (Boolean(message.failed) &&
                        trimmedContent ===
                          copy("Не удалось завершить ответ.")));
                  const showContentBubble =
                    Boolean(trimmedContent) && !redundantStatusBubble;
                  const showInlineRetry = Boolean(
                    isLastMessage &&
                      !pending &&
                      onRetry &&
                      (message.cancelled || message.failed),
                  );

                  return (
                    <MessageScrollerItem
                      key={message.id}
                      messageId={message.id}
                    >
                      {contextBoundaries.has(message.id) && (
                        <AssistantContextBoundary
                          label={message.contextLabel}
                        />
                      )}
                      <Message
                        align={message.role === "user" ? "end" : "start"}
                      >
                        <MessageContent
                          className={
                            message.role === "user"
                              ? "max-w-[88%]"
                              : "max-w-full"
                          }
                        >
                          {message.contextLabel && message.role === "user" && (
                            <p className="text-right text-[10px] text-muted-foreground">
                              {message.contextLabel}
                            </p>
                          )}
                          {message.role === "user" && message.skillSlug && (
                            <div className="flex justify-end">
                              <span
                                className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary"
                                title={
                                  message.skillTitle
                                    ? copy("Активное умение: {{value0}}", {
                                        value0: message.skillTitle,
                                      })
                                    : `/${message.skillSlug}`
                                }
                              >
                                <Sparkles
                                  className="size-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  /{message.skillSlug}
                                </span>
                              </span>
                            </div>
                          )}
                          {message.role === "user" &&
                            Boolean(message.attachments?.length) && (
                              <AssistantMessageAttachments
                                attachments={message.attachments}
                              />
                            )}
                          {message.role === "assistant" && (
                            <AssistantProgress
                              activity={message.activity}
                              draft={message.activityDraft}
                              working={isWorkingMessage}
                              summary={message.summary}
                            />
                          )}
                          {showContentBubble && (
                            <div
                              className={`min-w-0 ${
                                message.role === "user"
                                  ? "whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm leading-6 text-primary-foreground [overflow-wrap:anywhere]"
                                  : "px-0.5 py-0.5"
                              }`}
                            >
                              {message.role === "user" ? (
                                message.content
                              ) : (
                                <AssistantMessageContent
                                  content={message.content}
                                />
                              )}
                            </div>
                          )}
                          {isWorkingMessage && (
                            <AssistantLiveStatus
                              startedAt={message.startedAt}
                              progress={progress}
                              stopping={stopping}
                              onStop={onStop}
                            />
                          )}
                          {message.truncated && (
                            <p className="text-xs text-muted-foreground">
                              {copy(
                                "Ответ достиг ограничения длины. Можно попросить продолжить.",
                              )}
                            </p>
                          )}
                          {(message.cancelled || message.failed) && (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <p>
                                {message.cancelled
                                  ? copy("Ответ остановлен.")
                                  : copy(
                                      "Ответ не завершён: соединение прервалось или произошла ошибка.",
                                    )}
                              </p>
                              {showInlineRetry && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 gap-1.5 px-2.5 text-xs"
                                  disabled={pending || !sendEnabled}
                                  onClick={onRetry}
                                >
                                  <RotateCcw className="size-3" />
                                  {copy("Повторить")}
                                </Button>
                              )}
                            </div>
                          )}
                          <AssistantCopyAnswer
                            message={message}
                            onRegenerate={
                              isLastMessage ? onRegenerate : undefined
                            }
                            regenerateDisabled={pending || !sendEnabled}
                          />
                          {message.role === "assistant" &&
                            message.proposals?.map(
                              (proposal, proposalIndex) => (
                                <AssistantFilterProposal
                                  key={proposalIndex}
                                  proposal={proposal}
                                />
                              ),
                            )}
                          {message.role === "assistant" &&
                            message.connectionWrites?.map((proposal) => (
                              <AssistantConnectionWrite
                                key={proposal.id}
                                proposal={proposal}
                              />
                            ))}
                          {message.role === "assistant" &&
                            message.writeProposals?.map((proposal) => (
                              <AssistantWriteProposal
                                key={proposal.proposalId}
                                proposal={proposal}
                              />
                            ))}
                          {message.role === "assistant" &&
                            message.records?.map((record) => (
                              <AssistantRecordCard
                                key={`${record.collection}:${record.recordId}`}
                                record={record}
                              />
                            ))}
                          {message.role === "assistant" &&
                            message.forms?.map((form, formIndex) => (
                              <AssistantFormCard
                                key={`${form.collection}:${formIndex}`}
                                form={form}
                              />
                            ))}
                          {message.role === "assistant" &&
                            message.selections?.map((selection) => (
                              <AssistantSelectionCard
                                key={selection.resultId}
                                selection={selection}
                              />
                            ))}
                          {message.role === "assistant" &&
                            message.pluginResults?.map((result) => (
                              <AssistantPluginResultCard
                                key={result.draftId}
                                result={result}
                              />
                            ))}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  );
                })}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton aria-label={copy("К последнему сообщению")}>
              <ArrowDown className="size-4" />
            </MessageScrollerButton>
          </MessageScroller>
        </MessageScrollerProvider>
      </div>
      <form
        className="assistant-composer shrink-0 border-t border-border/60 bg-background/60 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {error && (
          <div
            role="alert"
            className="mb-3 max-h-28 space-y-2 overflow-y-auto rounded-lg bg-destructive/10 p-3 text-xs leading-5 text-destructive"
          >
            <p>{copy(error)}</p>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending || !sendEnabled}
                onClick={onRetry}
              >
                <RotateCcw />
                {copy("Повторить")}
              </Button>
            )}
            {errorSummary && <AssistantUsageSummary summary={errorSummary} />}
          </div>
        )}
        <div
          ref={composerRef}
          className="relative"
        >
          <AssistantSkillMenu
            open={menuOpen}
            mode={menuMode ?? "slash"}
            query={activeQuery}
            onQueryChange={(nextQuery) => {
              setPickerQuery(nextQuery);
              setActiveSkillIndex(0);
            }}
            collectionSkills={groupedSkills.collectionSkills}
            generalSkills={groupedSkills.generalSkills}
            totalCount={skills.length}
            activeIndex={safeActiveIndex}
            onActiveIndexChange={setActiveSkillIndex}
            selectedSlug={selectedSkill?.slug ?? null}
            loading={skillsLoading}
            onSelect={attachSkill}
            onClose={closeSkillMenu}
            listboxId={skillListboxId}
          />
          <InputGroup className="bg-background">
            {(contextControl || selectedSkill || attachments.length > 0) && (
              <InputGroupAddon
                align="block-start"
                className="flex-wrap gap-1.5 pb-0 pt-2"
              >
                {contextControl}
                {selectedSkill && (
                  <span
                    data-slot="assistant-selected-skill"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs text-foreground"
                    title={copy("Активное умение: {{value0}}", {
                      value0: selectedSkill.title,
                    })}
                  >
                    <span className="shrink-0 font-mono text-[11px] font-medium text-primary">
                      /{selectedSkill.slug}
                    </span>
                    <span className="truncate text-xs font-medium">
                      · {selectedSkill.title}
                    </span>
                    <button
                      type="button"
                      className="ml-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-primary/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={copy("Убрать умение")}
                      disabled={pending}
                      onClick={() => {
                        onSelectSkill?.(null);
                        input.current?.focus({ preventScroll: true });
                      }}
                    >
                      <X
                        className="size-3"
                        aria-hidden="true"
                      />
                    </button>
                  </span>
                )}
                {attachments.length > 0 && onRemoveAttachment && (
                  <AssistantComposerAttachments
                    attachments={attachments}
                    disabled={pending}
                    onRemove={onRemoveAttachment}
                  />
                )}
              </InputGroupAddon>
            )}
            <InputGroupTextarea
              ref={input}
              value={draft}
              onPaste={handlePaste}
              onChange={(event) => {
                const nextValue = event.target.value;
                onDraft(nextValue);
                setActiveSkillIndex(0);
                if (
                  dismissedSlashDraft !== null &&
                  nextValue !== dismissedSlashDraft
                ) {
                  setDismissedSlashDraft(null);
                }
              }}
              aria-label={copy("Сообщение ассистенту")}
              aria-describedby="assistant-input-hint"
              aria-expanded={menuMode === "slash" && menuOpen}
              aria-controls={menuOpen ? skillListboxId : undefined}
              aria-activedescendant={
                menuMode === "slash" &&
                menuOpen &&
                groupedSkills.flatSkills[safeActiveIndex]
                  ? `${skillListboxId}-option-${safeActiveIndex}`
                  : undefined
              }
              placeholder={copy("Спросите что-нибудь…")}
              rows={2}
              maxLength={maxLength}
              className="max-h-[min(8rem,20cqh)] min-h-12 text-sm"
              onKeyDown={(event) => {
                if (menuMode === "slash" && menuOpen) {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    if (groupedSkills.flatSkills.length > 0) {
                      setActiveSkillIndex(
                        (safeActiveIndex + 1) % groupedSkills.flatSkills.length,
                      );
                    }
                    return;
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    if (groupedSkills.flatSkills.length > 0) {
                      setActiveSkillIndex(
                        (safeActiveIndex -
                          1 +
                          groupedSkills.flatSkills.length) %
                          groupedSkills.flatSkills.length,
                      );
                    }
                    return;
                  }
                  if (
                    (event.key === "Tab" ||
                      (event.key === "Enter" && !event.shiftKey)) &&
                    !event.nativeEvent.isComposing
                  ) {
                    const candidate = groupedSkills.flatSkills[safeActiveIndex];
                    if (candidate) {
                      event.preventDefault();
                      attachSkill(candidate);
                      return;
                    }
                    if (event.key === "Tab") {
                      event.preventDefault();
                      return;
                    }
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    closeSkillMenu();
                    return;
                  }
                }
                if (
                  event.key === "Backspace" &&
                  !draft &&
                  selectedSkill &&
                  !pending
                ) {
                  event.preventDefault();
                  onSelectSkill?.(null);
                  return;
                }
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            <InputGroupAddon
              align="block-end"
              className="assistant-composer-actions justify-between gap-2"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                {onAddAttachments && (
                  <>
                    <input
                      ref={fileInput}
                      type="file"
                      multiple
                      accept={acceptAttr}
                      className="hidden"
                      tabIndex={-1}
                      aria-hidden="true"
                      onChange={(event) => {
                        const chosen = Array.from(event.target.files ?? []);
                        event.target.value = "";
                        if (chosen.length) {
                          onAddAttachments(chosen);
                        }
                      }}
                    />
                    <InputGroupButton
                      type="button"
                      variant={attachments.length > 0 ? "secondary" : "ghost"}
                      size="icon-xs"
                      className="size-6 shrink-0"
                      disabled={
                        !canAttachFiles || attachments.length >= maxAttachments
                      }
                      aria-label={copy("Прикрепить файл")}
                      title={
                        attachmentsStatus?.storageConfigured === false
                          ? copy(
                              "Прикрепить файл (CSV, TSV, текст до 200 КБ; для изображений, PDF и XLSX подключите S3)",
                            )
                          : copy(
                              "Прикрепить файл (изображение, CSV/XLSX, PDF, DOCX, текст)",
                            )
                      }
                      onClick={() => fileInput.current?.click()}
                    >
                      <Paperclip className="size-3.5" />
                    </InputGroupButton>
                  </>
                )}
                {onSelectSkill && (
                  <InputGroupButton
                    type="button"
                    variant={selectedSkill || menuOpen ? "secondary" : "ghost"}
                    size="xs"
                    className="h-6 shrink-0 gap-1 px-2 text-[11px] font-medium"
                    disabled={pending || !sendEnabled}
                    aria-label={copy("Выбрать умение")}
                    aria-expanded={menuOpen}
                    aria-haspopup="listbox"
                    aria-controls={menuOpen ? skillListboxId : undefined}
                    title={copy("Введите / для выбора умения")}
                    onClick={() => {
                      if (menuOpen) {
                        closeSkillMenu();
                      } else {
                        setPickerQuery("");
                        setActiveSkillIndex(0);
                        setPickerOpen(true);
                      }
                    }}
                  >
                    <span
                      className="font-mono text-primary"
                      aria-hidden="true"
                    >
                      /
                    </span>
                    <span>{copy("Умения")}</span>
                  </InputGroupButton>
                )}
                <span
                  id="assistant-input-hint"
                  className="truncate text-[11px] font-normal text-muted-foreground"
                >
                  {copy("Shift + Enter")}
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="size-6 shrink-0 text-muted-foreground"
                      aria-label={copy("О передаче данных AI-провайдеру")}
                      title={copy(
                        "Запрошенные данные передаются AI-провайдеру · ответы стоит проверять",
                      )}
                    >
                      <Info className="size-3.5" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="start"
                    className="w-64 p-2.5 text-xs leading-5 text-muted-foreground"
                  >
                    {copy(
                      "Запрошенные данные передаются AI-провайдеру · ответы стоит проверять",
                    )}
                  </PopoverContent>
                </Popover>
              </div>
              {pending ? (
                <InputGroupButton
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  className="shrink-0 rounded-lg"
                  disabled={stopping}
                  onClick={onStop}
                  aria-label={copy("Остановить запрос")}
                  title={copy("Остановить запрос")}
                >
                  <Square className="size-3.5 fill-current" />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="icon-sm"
                  className="shrink-0 rounded-lg"
                  disabled={
                    (!draft.trim() && !hasReadyAttachments) ||
                    hasUploadingAttachments ||
                    !sendEnabled
                  }
                  aria-label={copy("Отправить сообщение")}
                >
                  <ArrowUp />
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
        </div>
      </form>
    </div>
  );
}
