import { AuthInputError } from "../auth/validation.js";
import { objectInput } from "../shared/input.js";
import type { AssistantConfig, ReasoningEffort } from "./config.js";
import type { AssistantDataAccess } from "@asmblyr/quorum-contracts";
import { isValidSkillSlug } from "../skills/validation.js";
import { parseAssistantDataAccess } from "./data-access.js";
import {
  parseAssistantContext,
  type AssistantContext,
} from "./context-input.js";

export interface AssistantMessageMediaPart {
  kind: "image" | "pdf";
  filename: string;
  mimeType: string;
  dataUrl: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Server-derived multimodal attachment parts; never accepted from request JSON. */
  media?: AssistantMessageMediaPart[];
  /** Server-derived untrusted attachment text block appended for the model only. */
  attachmentContext?: string;
}
export interface AssistantInput {
  messages: ChatMessage[];
  reasoningEffort: ReasoningEffort | null;
  thinking: boolean;
  context?: AssistantContext | null;
  dataAccess?: AssistantDataAccess;
  skillSlug?: string | null;
  /** Server-derived conversation memory; never accepted from request JSON. */
  memory?: string;
}
export const assistantLimits = {
  maxMessages: 31,
  maxMessageChars: 8000,
  maxConversationChars: 32000,
};

function parseOptionalSkillSlug(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string") {
    throw new AuthInputError("Invalid skill slug");
  }
  const slug = value.trim();
  if (!isValidSkillSlug(slug)) {
    throw new AuthInputError("Invalid skill slug");
  }
  return slug;
}

export function parseAssistantInput(
  value: unknown,
  config: AssistantConfig,
): AssistantInput {
  const body = objectInput(value, [
    "messages",
    "settings",
    "context",
    "dataAccess",
    "skillSlug",
  ]);
  if (
    !Array.isArray(body.messages) ||
    !body.messages.length ||
    body.messages.length > assistantLimits.maxMessages
  ) {
    throw new AuthInputError("Expected 1–31 conversation messages");
  }
  let total = 0;
  const messages = body.messages.map((item, index): ChatMessage => {
    const message = objectInput(item, ["role", "content"]);
    const expectedRole = index % 2 === 0 ? "user" : "assistant";
    if (
      message.role !== expectedRole ||
      typeof message.content !== "string" ||
      !message.content.trim() ||
      message.content.length > assistantLimits.maxMessageChars ||
      message.content.includes("\0")
    ) {
      throw new AuthInputError(
        "Expected alternating user/assistant messages up to 8000 characters",
      );
    }
    total += message.content.length;
    return { role: expectedRole, content: message.content.trim() };
  });
  if (
    messages.at(-1)?.role !== "user" ||
    total > assistantLimits.maxConversationChars
  ) {
    throw new AuthInputError(
      "Conversation must end with a user message and fit within 32000 characters",
    );
  }
  const settings =
    body.settings === undefined
      ? {}
      : objectInput(body.settings, ["reasoningEffort", "thinking"]);
  const reasoningEffort = settings.reasoningEffort ?? config.defaultEffort;
  if (
    reasoningEffort !== null &&
    !config.reasoningOptions.includes(reasoningEffort as ReasoningEffort)
  ) {
    throw new AuthInputError("Unsupported reasoning effort");
  }
  const thinking = settings.thinking ?? config.defaultThinking;
  if (
    typeof thinking !== "boolean" ||
    (config.thinking === "required" && !thinking) ||
    (config.thinking === "unsupported" && settings.thinking !== undefined)
  )
    throw new AuthInputError("Unsupported thinking setting");
  const context = parseAssistantContext(body.context);
  const dataAccess = parseAssistantDataAccess(body.dataAccess, context);
  const skillSlug = parseOptionalSkillSlug(body.skillSlug);
  return {
    messages,
    reasoningEffort: reasoningEffort as ReasoningEffort | null,
    thinking,
    ...(body.context === undefined ? {} : { context }),
    ...(dataAccess ? { dataAccess } : {}),
    ...(skillSlug ? { skillSlug } : {}),
  };
}
