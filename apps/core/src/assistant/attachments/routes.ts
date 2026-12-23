import type { FastifyInstance } from "fastify";
import type { Knex } from "knex";
import { credentialRateLimit } from "../../auth/rate-limit.js";
import {
  fileError,
  parseFileId,
  uploadHeaders,
} from "../../files/validation.js";
import type { FileStorage } from "../../files/storage/types.js";
import type { RuntimeSource } from "../../shared/runtime-source.js";
import { MAX_ATTACHMENT_BYTES } from "./limits.js";
import {
  deleteAssistantAttachment,
  readAttachmentPreview,
  uploadAssistantAttachment,
} from "./service.js";

export function registerAssistantAttachmentRoutes(
  app: FastifyInstance,
  database: Knex | null,
  storageSource: RuntimeSource<FileStorage>,
  authorize: (authorization?: string) => Promise<{ principal: { id: string } }>,
) {
  app.register(async (scope) => {
    // Authenticate before buffering upload bytes so anonymous requests always receive 401.
    scope.addHook("onRequest", async (request, reply) => {
      reply.header("Cache-Control", "private, no-store");
      await authorize(request.headers.authorization);
    });

    scope.addContentTypeParser(
      "application/octet-stream",
      { parseAs: "buffer", bodyLimit: MAX_ATTACHMENT_BYTES },
      (_request, body, done) => done(null, body),
    );

    scope.post(
      "/assistant/attachments",
      { bodyLimit: MAX_ATTACHMENT_BYTES, onRequest: credentialRateLimit(30) },
      async (request, reply) => {
        const access = await authorize(request.headers.authorization);
        if (
          !Buffer.isBuffer(request.body) ||
          request.headers["content-type"]?.split(";")[0] !==
            "application/octet-stream"
        ) {
          throw fileError(
            "Отправьте содержимое файла как application/octet-stream",
            415,
          );
        }
        const summary = await uploadAssistantAttachment(
          database!,
          storageSource,
          access.principal.id,
          request.body,
          uploadHeaders(request.headers),
        );
        return reply.code(201).send({ data: summary });
      },
    );

    scope.get<{ Params: { id: string } }>(
      "/assistant/attachments/:id/preview",
      async (request, reply) => {
        const access = await authorize(request.headers.authorization);
        const { row, stream } = await readAttachmentPreview(
          database!,
          storageSource,
          access.principal.id,
          parseFileId(request.params.id),
        );
        return reply
          .header("Cache-Control", "private, no-store")
          .header("Content-Type", row.mime_type)
          .header("Content-Length", String(row.size))
          .header("X-Content-Type-Options", "nosniff")
          .header("Content-Security-Policy", "default-src 'none'; sandbox")
          .header(
            "Content-Disposition",
            `inline; filename="preview"; filename*=UTF-8''${encodeURIComponent(row.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
          )
          .send(stream);
      },
    );

    scope.delete<{ Params: { id: string } }>(
      "/assistant/attachments/:id",
      async (request, reply) => {
        reply.header("Cache-Control", "private, no-store");
        const access = await authorize(request.headers.authorization);
        await deleteAssistantAttachment(
          database!,
          storageSource,
          access.principal.id,
          parseFileId(request.params.id),
        );
        return reply.code(204).send();
      },
    );
  });
}
