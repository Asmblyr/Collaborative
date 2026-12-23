"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AssistantAttachmentSummary,
  AssistantProgress,
  AssistantSkillSummary,
  AssistantTurnSummary,
  AssistantDataAccess,
} from "@asmblyr/quorum-contracts";
import type { ComposerAttachment } from "./assistant-types";
import {
  deleteAssistantAttachment,
  guessAttachmentKind,
  uploadAssistantAttachment,
  validateAttachmentBeforeUpload,
} from "./assistant-attachments-client";
import type { FilterProposal } from "./assistant-context-types";
import { AssistantRequest, AssistantResponseError } from "./assistant-stream";
import {
  contextLabel,
  contextScope,
  type PageContext,
} from "./assistant-context-types";
import { useAssistantContext } from "./assistant-context";
import { useAssistantStatus } from "./use-assistant-status";
import {
  lastAssistantTurn,
  removeTrailingTurn,
  replaceTurnMessage,
  type LastAssistantTurn,
} from "./assistant-turn-message";
import { useUiCopy } from "@/lib/ui-copy";
import { useAssistantConversation } from "./use-assistant-conversation";
import {
  cloneRetrySnapshot,
  createSendSnapshot,
  type SendSnapshot,
} from "./assistant-skills-state";

export function useAssistant(
  open: boolean,
  context: PageContext | null = null,
  dataAccess?: AssistantDataAccess,
  onSkillUnavailable?: () => void,
) {
  const copy = useUiCopy();

  const collectionDisplayName = useAssistantContext()?.collectionDisplayName;
  const { status, settings, setSettings, availability, reload } =
    useAssistantStatus(open);
  const [pending, setPending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState<AssistantProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorSummary, setErrorSummary] = useState<
    AssistantTurnSummary | undefined
  >();
  const [selectedSkill, setSelectedSkill] =
    useState<AssistantSkillSummary | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const uploadControllers = useRef<Map<string, AbortController>>(new Map());
  const [retryPrompt, setRetryPrompt] = useState<{
    content: string;
    snapshot: SendSnapshot;
    skillTitle?: string;
    attachments?: AssistantAttachmentSummary[];
  } | null>(null);
  const [lastCompletedPrompt, setLastCompletedPrompt] = useState<{
    assistantId: string;
    content: string;
    snapshot: SendSnapshot;
    skillTitle?: string;
    attachments?: AssistantAttachmentSummary[];
  } | null>(null);
  const active = useRef<AssistantRequest | null>(null);

  const clearComposerAttachments = useCallback((deleteDrafts: boolean) => {
    for (const controller of uploadControllers.current.values()) {
      controller.abort();
    }
    uploadControllers.current.clear();
    for (const item of attachmentsRef.current) {
      if (item.localPreviewUrl) {
        URL.revokeObjectURL(item.localPreviewUrl);
      }
      if (deleteDrafts && item.status === "ready" && item.summary) {
        void deleteAssistantAttachment(item.summary.id);
      }
    }
    attachmentsRef.current = [];
    setAttachments([]);
  }, []);

  const resetErrors = useCallback(() => {
    setError(null);
    setErrorSummary(undefined);
    setRetryPrompt(null);
    setLastCompletedPrompt(null);
    setSelectedSkill(null);
    clearComposerAttachments(true);
  }, [clearComposerAttachments]);
  const conversation = useAssistantConversation(
    open && status.available && availability.phase !== "denied",
    resetErrors,
  );
  const { messages, setMessages, draft, setDraft, history } = conversation;

  useEffect(
    () => () => {
      const controller = active.current;
      active.current = null;
      controller?.abort();
      for (const upload of uploadControllers.current.values()) {
        upload.abort();
      }
      uploadControllers.current.clear();
      for (const item of attachmentsRef.current) {
        if (item.localPreviewUrl) {
          URL.revokeObjectURL(item.localPreviewUrl);
        }
      }
    },
    [],
  );

  const addAttachments = useCallback(
    (files: readonly File[]) => {
      if (!files.length || pending || !status.available) {
        return;
      }
      setError(null);
      let currentCount = attachmentsRef.current.length;
      const toUpload: { entry: ComposerAttachment; file: File }[] = [];

      for (const file of files) {
        const validationError = validateAttachmentBeforeUpload(
          file,
          status.attachments,
          currentCount,
          copy,
        );
        if (validationError) {
          setError(validationError);
          break;
        }
        const localId = crypto.randomUUID();
        const kind = guessAttachmentKind(file);
        const localPreviewUrl =
          kind === "image" ? URL.createObjectURL(file) : undefined;
        toUpload.push({
          file,
          entry: {
            localId,
            filename: file.name,
            size: file.size,
            kind,
            status: "uploading",
            localPreviewUrl,
          },
        });
        currentCount += 1;
      }

      if (!toUpload.length) {
        return;
      }
      const nextList = [
        ...attachmentsRef.current,
        ...toUpload.map((item) => item.entry),
      ];
      attachmentsRef.current = nextList;
      setAttachments(nextList);

      for (const { entry, file } of toUpload) {
        const controller = new AbortController();
        uploadControllers.current.set(entry.localId, controller);
        void uploadAssistantAttachment(file, controller.signal, copy)
          .then((summary) => {
            if (controller.signal.aborted) {
              void deleteAssistantAttachment(summary.id);
              return;
            }
            const updated = attachmentsRef.current.map((item) =>
              item.localId === entry.localId
                ? {
                    ...item,
                    kind: summary.kind,
                    status: "ready" as const,
                    summary,
                    error: undefined,
                  }
                : item,
            );
            attachmentsRef.current = updated;
            setAttachments(updated);
          })
          .catch((failure: unknown) => {
            if (controller.signal.aborted) {
              return;
            }
            const message =
              failure instanceof Error
                ? failure.message
                : copy("Не удалось загрузить файл.");
            const updated = attachmentsRef.current.map((item) =>
              item.localId === entry.localId
                ? { ...item, status: "error" as const, error: message }
                : item,
            );
            attachmentsRef.current = updated;
            setAttachments(updated);
          })
          .finally(() => {
            uploadControllers.current.delete(entry.localId);
          });
      }
    },
    [copy, pending, status.attachments, status.available],
  );

  const removeAttachment = useCallback((localId: string) => {
    const controller = uploadControllers.current.get(localId);
    if (controller) {
      controller.abort();
      uploadControllers.current.delete(localId);
    }
    const target = attachmentsRef.current.find(
      (item) => item.localId === localId,
    );
    if (target?.localPreviewUrl) {
      URL.revokeObjectURL(target.localPreviewUrl);
    }
    if (target?.status === "ready" && target.summary) {
      void deleteAssistantAttachment(target.summary.id);
    }
    const updated = attachmentsRef.current.filter(
      (item) => item.localId !== localId,
    );
    attachmentsRef.current = updated;
    setAttachments(updated);
  }, []);

  function send(
    input: string,
    retrySnapshot?: SendSnapshot,
    replaceTurn?: Pick<LastAssistantTurn, "userId" | "assistantId">,
    retrySkillTitle?: string,
    retryAttachments?: AssistantAttachmentSummary[],
  ) {
    const content = input.trim();
    const readySummaries = retrySnapshot
      ? (retryAttachments ?? [])
      : attachmentsRef.current
          .filter((item) => item.status === "ready" && item.summary)
          .map((item) => item.summary!);
    const hasUploading =
      !retrySnapshot &&
      attachmentsRef.current.some((item) => item.status === "uploading");
    const attachmentIds = retrySnapshot
      ? (retrySnapshot.attachmentIds ?? [])
      : readySummaries.map((item) => item.id);
    if (
      (!content && !attachmentIds.length) ||
      hasUploading ||
      active.current ||
      history.loading ||
      availability.phase !== "ready" ||
      !status.available ||
      !status.limits
    ) {
      return false;
    }
    if (content.length > status.limits.maxMessageChars) {
      setError(copy("Сообщение слишком длинное."));
      return false;
    }
    const controller = new AssistantRequest();
    active.current = controller;
    const messageId = crypto.randomUUID();
    const replyId = crypto.randomUUID();
    const startedAt = Date.now();
    // Keep visible history, but never carry another page's context into this turn.
    const snapshot: SendSnapshot = retrySnapshot
      ? cloneRetrySnapshot(retrySnapshot, dataAccess)
      : createSendSnapshot({
          content,
          messageId,
          attachmentIds,
          settings,
          context,
          dataAccess,
          skillSlug: selectedSkill?.slug ?? null,
        });
    const skillTitle = retrySnapshot ? retrySkillTitle : selectedSkill?.title;
    if (!retrySnapshot && selectedSkill) {
      setSelectedSkill(null);
    }
    if (!retrySnapshot && attachmentsRef.current.length) {
      clearComposerAttachments(false);
    }
    const scope = contextScope(snapshot.context, snapshot.dataAccess);
    const label = contextLabel(
      snapshot.context,
      collectionDisplayName,
      copy,
      snapshot.dataAccess,
    );
    setMessages((previous) => {
      const base = replaceTurn
        ? removeTrailingTurn(previous, replaceTurn)
        : previous;
      return [
        ...base,
        {
          id: messageId,
          role: "user",
          content,
          ...(readySummaries.length ? { attachments: readySummaries } : {}),
          contextScope: scope,
          contextLabel: label,
          ...(snapshot.skillSlug
            ? {
                skillSlug: snapshot.skillSlug,
                ...(skillTitle ? { skillTitle } : {}),
              }
            : {}),
        },
        {
          id: replyId,
          role: "assistant",
          content: "",
          streaming: true,
          activity: [],
          startedAt,
          contextScope: scope,
        },
      ];
    });
    setPending(true);
    setStopping(false);
    setProgress(null);
    setError(null);
    setErrorSummary(undefined);
    setRetryPrompt(null);
    void (async () => {
      try {
        const session = await history.ensure(controller.controller.signal);
        conversation.selectDraft(session.id);
        const result = await controller.send(
          { ...snapshot, messageId, conversationId: session.id },
          (next) => {
            if (active.current === controller) {
              setProgress(next);
            }
          },
          undefined,
          () => {
            if (active.current !== controller) {
              return;
            }
            setMessages((previous) =>
              replaceTurnMessage(previous, {
                id: replyId,
                role: "assistant",
                content: controller.text,
                activity: [...controller.activity],
                activityDraft: controller.activityDraft,
                startedAt,
                streaming: true,
                contextScope: scope,
              }),
            );
          },
        );
        if (typeof result.content !== "string") {
          throw new Error(copy("Не удалось прочитать ответ ассистента"));
        }
        if (active.current !== controller) {
          return;
        }
        const savedReplyId = result.conversation?.assistantMessageId ?? replyId;
        setMessages((previous) =>
          replaceTurnMessage(
            previous,
            {
              id: savedReplyId,
              role: "assistant",
              content: result.content,
              activity: result.activity ?? controller.activity,
              truncated: result.truncated,
              proposals: result.proposals as FilterProposal[] | undefined,
              selections: result.selections,
              pluginResults: result.pluginResults,
              connectionWrites: result.connectionWrites,
              writeProposals: result.writeProposals,
              records: result.records,
              forms: result.forms,
              summary: result.summary,
              contextScope: scope,
            },
            replyId,
          ),
        );
        setLastCompletedPrompt({
          assistantId: savedReplyId,
          content,
          snapshot,
          skillTitle,
          attachments: readySummaries.length ? readySummaries : undefined,
        });
        if (result.conversation) {
          history.update(result.conversation);
        }
      } catch (failure) {
        if (active.current !== controller) {
          return;
        }
        const savedReplyId =
          failure instanceof AssistantResponseError
            ? (failure.conversation?.assistantMessageId ?? replyId)
            : replyId;
        if (failure instanceof AssistantResponseError && failure.conversation) {
          history.update(failure.conversation);
        }
        const cancelled =
          controller.stopping ||
          (failure instanceof AssistantResponseError &&
            failure.code === "assistant_cancelled");
        const summary =
          failure instanceof AssistantResponseError
            ? failure.summary
            : undefined;
        setMessages((previous) =>
          replaceTurnMessage(
            previous,
            {
              id: savedReplyId,
              role: "assistant",
              content: controller.text,
              cancelled,
              failed: !cancelled,
              activity: controller.activity,
              activityDraft: controller.activityDraft,
              contextScope: scope,
              summary,
            },
            replyId,
          ),
        );
        setRetryPrompt({
          content,
          snapshot,
          skillTitle,
          attachments: readySummaries.length ? readySummaries : undefined,
        });
        if (cancelled) {
          return;
        }
        if (!controller.text) {
          setErrorSummary(summary);
        }
        if (
          failure instanceof AssistantResponseError &&
          failure.code === "skill_unavailable"
        ) {
          onSkillUnavailable?.();
          setError(copy("Умение недоступно"));
          return;
        }
        setError(
          failure instanceof Error &&
            failure.name !== "TimeoutError" &&
            failure.name !== "TypeError"
            ? failure.message
            : copy(
                "Не удалось дождаться ответа. Проверьте соединение и попробуйте ещё раз.",
              ),
        );
      } finally {
        if (active.current === controller) {
          active.current = null;
          setPending(false);
          setStopping(false);
          setProgress(null);
        }
      }
    })();
    return true;
  }

  async function restart() {
    if (active.current || history.loading) {
      return;
    }
    try {
      if (!(await conversation.newSession())) {
        return;
      }
    } catch {
      setError(copy("Не удалось создать сессию."));
      return;
    }
    setPending(false);
    setStopping(false);
    setProgress(null);
  }

  const trailingTurn = lastAssistantTurn(messages);
  const canRetry = Boolean(retryPrompt || trailingTurn?.incomplete);
  const canRegenerate = Boolean(trailingTurn && !trailingTurn.incomplete);

  return {
    status,
    availability,
    reloadStatus: reload,
    statusReady: availability.phase === "ready",
    sendEnabled:
      availability.phase === "ready" && status.available && !history.loading,
    settings,
    setSettings,
    selectedSkill,
    setSelectedSkill,
    attachments,
    addAttachments,
    removeAttachment,
    messages,
    draft,
    setDraft,
    hasDraft: conversation.hasDraft,
    savedDraftId: conversation.savedDraftId,
    pending,
    stopping,
    progress,
    stop: () => {
      if (!active.current) {
        return;
      }
      setStopping(true);
      active.current.stop();
    },
    error,
    errorSummary,
    send,
    restart,
    retry: canRetry
      ? () => {
          const prompt = retryPrompt?.content ?? trailingTurn?.content ?? "";
          if (!prompt && !retryPrompt?.snapshot.attachmentIds?.length) {
            return;
          }
          const replace = trailingTurn?.incomplete ? trailingTurn : undefined;
          if (
            send(
              prompt,
              retryPrompt?.snapshot,
              replace,
              retryPrompt?.skillTitle,
              retryPrompt?.attachments,
            )
          ) {
            setDraft((previous) => (previous === prompt ? "" : previous));
          }
        }
      : undefined,
    regenerate: canRegenerate
      ? () => {
          if (!trailingTurn) {
            return;
          }
          const completed =
            lastCompletedPrompt?.assistantId === trailingTurn.assistantId
              ? lastCompletedPrompt
              : undefined;
          send(
            trailingTurn.content,
            completed?.snapshot,
            trailingTurn,
            completed?.skillTitle,
            completed?.attachments,
          );
        }
      : undefined,
    history,
  };
}
