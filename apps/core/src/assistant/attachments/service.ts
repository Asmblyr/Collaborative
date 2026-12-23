import { createHash, randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import type { Knex } from "knex";
import type { AssistantAttachmentSummary } from "@asmblyr/quorum-contracts";
import { fileError } from "../../files/validation.js";
import { StorageError, type FileStorage } from "../../files/storage/types.js";
import {
  resolveRuntime,
  type RuntimeSource,
} from "../../shared/runtime-source.js";
import { AssistantProviderError } from "../provider-error.js";
import {
  DRAFT_TTL_MS,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  toAttachmentSummary,
  type AssistantAttachmentRow,
} from "./limits.js";
import { parseUploadedAttachment } from "./parse.js";

const attachmentTable = (db: Knex) =>
  db<AssistantAttachmentRow>("asmblyr_assistant_attachments").withSchema(
    "public",
  );

const messageAttachmentTable = (db: Knex) =>
  db<{ message_id: string; attachment_id: string; position: number }>(
    "asmblyr_assistant_message_attachments",
  ).withSchema("public");

async function resolveStorage(
  source: RuntimeSource<FileStorage>,
  database?: Knex,
): Promise<FileStorage | null> {
  if (database && typeof source === "function") {
    return (source as (database?: Knex) => Promise<FileStorage | null>)(
      database,
    );
  }
  return resolveRuntime(source);
}

async function cleanupExpiredDrafts(
  db: Knex,
  storageSource: RuntimeSource<FileStorage>,
  ownerId: string,
): Promise<void> {
  const expired = await attachmentTable(db)
    .where({ user_id: ownerId })
    .whereIn("status", ["draft", "failed"])
    .whereNotNull("expires_at")
    .where("expires_at", "<", new Date())
    .limit(20)
    .select("id", "storage", "object_key");
  if (!expired.length) {
    return;
  }
  const provider = await resolveStorage(storageSource);
  for (const row of expired) {
    if (row.object_key && provider && provider.id === row.storage) {
      await provider.delete(row.object_key).catch(() => {});
    }
  }
  await attachmentTable(db)
    .whereIn(
      "id",
      expired.map((row) => row.id),
    )
    .delete();
}

export async function uploadAssistantAttachment(
  db: Knex,
  storageSource: RuntimeSource<FileStorage>,
  ownerId: string,
  content: Buffer,
  input: { filename: string; mimeType: string },
): Promise<AssistantAttachmentSummary> {
  const currentStorage = await resolveStorage(storageSource);
  const parsed = await parseUploadedAttachment(
    content,
    input,
    Boolean(currentStorage),
  );
  const id = randomUUID();
  const sha256 = createHash("sha256").update(content).digest("hex");
  const expiresAt = new Date(Date.now() + DRAFT_TTL_MS);

  // Opportunistic cleanup of expired drafts for the caller.
  await cleanupExpiredDrafts(db, storageSource, ownerId).catch(() => {});

  if (!currentStorage) {
    const [saved] = await attachmentTable(db)
      .insert({
        id,
        user_id: ownerId,
        conversation_id: null,
        storage: "inline",
        object_key: null,
        filename: input.filename,
        mime_type: parsed.mimeType,
        kind: parsed.kind,
        size: content.length,
        sha256,
        extracted_text: parsed.extractedText,
        structured_data: parsed.structuredData
          ? (db.raw("?::jsonb", [
              JSON.stringify(parsed.structuredData),
            ]) as unknown as AssistantAttachmentRow["structured_data"])
          : null,
        meta: db.raw("?::jsonb", [
          JSON.stringify(parsed.meta),
        ]) as unknown as AssistantAttachmentRow["meta"],
        status: "draft",
        expires_at: expiresAt,
      })
      .returning("*");
    return toAttachmentSummary(saved);
  }

  const objectKey = `assistant-attachments/${id}`;
  const provider = await db.transaction(async (trx) => {
    if (typeof storageSource === "function") {
      await trx("asmblyr_integration_settings")
        .withSchema("public")
        .where({ id: 1 })
        .forShare()
        .first();
    }
    const resolved = await resolveStorage(storageSource, trx);
    if (!resolved) {
      throw new StorageError();
    }
    await attachmentTable(trx).insert({
      id,
      user_id: ownerId,
      conversation_id: null,
      storage: resolved.id,
      object_key: objectKey,
      filename: input.filename,
      mime_type: parsed.mimeType,
      kind: parsed.kind,
      size: content.length,
      sha256,
      extracted_text: parsed.extractedText,
      structured_data: parsed.structuredData
        ? (trx.raw("?::jsonb", [
            JSON.stringify(parsed.structuredData),
          ]) as unknown as AssistantAttachmentRow["structured_data"])
        : null,
      meta: trx.raw("?::jsonb", [
        JSON.stringify(parsed.meta),
      ]) as unknown as AssistantAttachmentRow["meta"],
      status: "uploading",
      expires_at: expiresAt,
    });
    return resolved;
  });

  try {
    await provider.put(objectKey, content, parsed.mimeType);
    const [saved] = await attachmentTable(db)
      .where({ id, user_id: ownerId })
      .update({ status: "draft" })
      .returning("*");
    return toAttachmentSummary(saved);
  } catch {
    await attachmentTable(db)
      .where({ id, status: "uploading" })
      .update({ status: "failed" })
      .catch(() => {});
    throw new StorageError();
  }
}

export async function bindMessageAttachments(
  trx: Knex,
  ownerId: string,
  conversationId: string,
  messageId: string,
  attachmentIds: readonly string[],
): Promise<AssistantAttachmentRow[]> {
  if (!attachmentIds.length) {
    return [];
  }
  const uniqueIds = [...new Set(attachmentIds)];
  if (uniqueIds.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new AssistantProviderError(
      400,
      "assistant_attachment_limit",
      `Можно прикрепить не более ${MAX_ATTACHMENTS_PER_MESSAGE} файлов к одному сообщению.`,
    );
  }
  const rows = await attachmentTable(trx)
    .where({ user_id: ownerId })
    .whereIn("id", uniqueIds)
    .forUpdate()
    .select("*");
  const byId = new Map(rows.map((row) => [row.id, row]));
  const now = Date.now();
  const ordered: AssistantAttachmentRow[] = [];

  for (const id of uniqueIds) {
    const row = byId.get(id);
    if (!row) {
      throw new AssistantProviderError(
        404,
        "assistant_attachment_unavailable",
        "Вложение не найдено или недоступно.",
      );
    }
    const validDraft =
      row.status === "draft" &&
      (row.conversation_id === null ||
        row.conversation_id === conversationId) &&
      (!row.expires_at || row.expires_at.getTime() > now);
    const validSameConversation =
      row.status === "attached" && row.conversation_id === conversationId;
    if (!validDraft && !validSameConversation) {
      throw new AssistantProviderError(
        409,
        "assistant_attachment_unavailable",
        "Вложение недоступно для этой сессии или срок черновика истёк.",
      );
    }
    ordered.push(row);
  }

  const draftIds = ordered
    .filter((row) => row.status === "draft")
    .map((row) => row.id);
  if (draftIds.length) {
    await attachmentTable(trx).whereIn("id", draftIds).update({
      conversation_id: conversationId,
      status: "attached",
      expires_at: null,
    });
  }

  await messageAttachmentTable(trx)
    .insert(
      ordered.map((row, position) => ({
        message_id: messageId,
        attachment_id: row.id,
        position,
      })),
    )
    .onConflict(["message_id", "attachment_id"])
    .ignore();

  return ordered.map((row) => ({
    ...row,
    conversation_id: conversationId,
    status: "attached",
    expires_at: null,
  }));
}

export async function deleteAssistantAttachment(
  db: Knex,
  storageSource: RuntimeSource<FileStorage>,
  ownerId: string,
  id: string,
): Promise<void> {
  const row = await attachmentTable(db).where({ id, user_id: ownerId }).first();
  if (!row) {
    throw fileError("Вложение не найдено", 404);
  }
  if (row.status === "attached") {
    throw fileError(
      "Вложение уже отправлено в сообщении и удаляется вместе с сессией.",
      409,
    );
  }
  if (row.object_key) {
    const provider = await resolveStorage(storageSource);
    if (provider && provider.id === row.storage) {
      await provider.delete(row.object_key).catch(() => {});
    }
  }
  await attachmentTable(db).where({ id, user_id: ownerId }).delete();
}

export async function readAttachmentPreview(
  db: Knex,
  storageSource: RuntimeSource<FileStorage>,
  ownerId: string,
  id: string,
): Promise<{ row: AssistantAttachmentRow; stream: Readable }> {
  const row = await attachmentTable(db)
    .where({ id, user_id: ownerId })
    .whereIn("status", ["draft", "attached"])
    .first();
  if (!row) {
    throw fileError("Вложение не найдено", 404);
  }
  if (row.kind !== "image" || !row.object_key) {
    throw fileError("Предпросмотр доступен только для изображений", 400);
  }
  const provider = await resolveStorage(storageSource);
  if (!provider || provider.id !== row.storage) {
    throw new StorageError();
  }
  const stream = await provider.get(row.object_key);
  return { row, stream };
}

export async function readAttachmentBinary(
  storageSource: RuntimeSource<FileStorage>,
  row: AssistantAttachmentRow,
): Promise<Buffer | null> {
  if (!row.object_key || row.storage === "inline") {
    return null;
  }
  const provider = await resolveStorage(storageSource);
  if (!provider || provider.id !== row.storage) {
    return null;
  }
  const stream = await provider.get(row.object_key);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_ATTACHMENT_BYTES) {
      stream.destroy();
      throw fileError("Размер вложения превышает допустимый предел", 413);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

export async function loadMessageAttachments(
  db: Knex,
  ownerId: string,
  messageIds: readonly string[],
): Promise<Map<string, AssistantAttachmentRow[]>> {
  const result = new Map<string, AssistantAttachmentRow[]>();
  if (!messageIds.length) {
    return result;
  }
  const rows = (await db("asmblyr_assistant_message_attachments as ma")
    .withSchema("public")
    .join("asmblyr_assistant_attachments as a", "a.id", "ma.attachment_id")
    .where("a.user_id", ownerId)
    .whereIn("ma.message_id", [...messageIds])
    .orderBy("ma.message_id", "asc")
    .orderBy("ma.position", "asc")
    .select(
      "a.*",
      "ma.message_id as linked_message_id",
    )) as (AssistantAttachmentRow & {
    linked_message_id: string;
  })[];

  for (const row of rows) {
    const list = result.get(row.linked_message_id) ?? [];
    list.push(row);
    result.set(row.linked_message_id, list);
  }
  return result;
}

export async function loadConversationAttachments(
  db: Knex,
  ownerId: string,
  conversationId: string,
): Promise<AssistantAttachmentRow[]> {
  return attachmentTable(db)
    .where({
      user_id: ownerId,
      conversation_id: conversationId,
      status: "attached",
    })
    .orderBy("created_at", "asc")
    .select("*");
}

export async function loadOwnedAttachment(
  db: Knex,
  ownerId: string,
  conversationId: string,
  attachmentId: string,
): Promise<AssistantAttachmentRow | null> {
  const row = await attachmentTable(db)
    .where({
      id: attachmentId,
      user_id: ownerId,
      conversation_id: conversationId,
      status: "attached",
    })
    .first();
  return row ?? null;
}
