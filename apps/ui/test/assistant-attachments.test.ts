import assert from "node:assert/strict";
import test from "node:test";
import {
  formatAttachmentSize,
  normalizePastedFile,
  validateAttachmentBeforeUpload,
} from "../src/components/assistant/assistant-attachments-client";
import { parseAssistantStatus } from "../src/components/assistant/assistant-status-request";
import { restoreAssistantMessages } from "../src/components/assistant/assistant-history-messages";

test("assistant attachment client validates extensions, sizes, limits, and pasted files", () => {
  const s3Status = {
    enabled: true,
    storageConfigured: true,
    maxPerMessage: 4,
    maxFileBytes: 10 * 1024 * 1024,
    maxImageBytes: 5 * 1024 * 1024,
    maxInlineBytes: 200 * 1024,
    acceptedExtensions: [".png", ".csv", ".pdf"],
  };
  const inlineStatus = {
    ...s3Status,
    storageConfigured: false,
    maxFileBytes: 200 * 1024,
    acceptedExtensions: [".csv", ".txt"],
  };

  assert.equal(
    validateAttachmentBeforeUpload(
      new File(["a,b\n1,2\n"], "data.csv", { type: "text/csv" }),
      s3Status,
      0,
    ),
    null,
  );
  assert.ok(
    validateAttachmentBeforeUpload(
      new File(["x"], "data.csv", { type: "text/csv" }),
      s3Status,
      4,
    ),
  );
  assert.ok(
    validateAttachmentBeforeUpload(
      new File(["png"], "shot.png", { type: "image/png" }),
      inlineStatus,
      0,
    )?.includes("S3"),
  );
  assert.equal(formatAttachmentSize(512), "512 Б");
  assert.equal(formatAttachmentSize(2048), "2.0 КБ");

  const pasted = normalizePastedFile(
    new File(["bin"], "", { type: "image/png" }),
    0,
  );
  assert.match(pasted.name, /\.png$/);
});

test("parseAssistantStatus parses attachments status and restoreAssistantMessages preserves attachments", () => {
  const status = parseAssistantStatus({
    data: {
      available: true,
      limits: {
        maxMessages: 31,
        maxMessageChars: 8000,
        maxConversationChars: 32000,
      },
      attachments: {
        enabled: true,
        storageConfigured: true,
        maxPerMessage: 4,
        maxFileBytes: 10485760,
        maxImageBytes: 5242880,
        maxInlineBytes: 204800,
        acceptedExtensions: [".png", ".csv"],
      },
      availableCollectionsCount: 0,
      canManageCollections: true,
    },
  });
  assert.equal(status.attachments?.storageConfigured, true);
  assert.deepEqual(status.attachments?.acceptedExtensions, [".png", ".csv"]);
  assert.equal(status.availableCollectionsCount, 0);
  assert.equal(status.canManageCollections, true);

  const restored = restoreAssistantMessages([
    {
      id: "m1",
      role: "user",
      content: "Check table",
      attachments: [
        {
          id: "a1",
          filename: "sales.csv",
          mimeType: "text/csv",
          kind: "table",
          size: 1024,
          previewUrl: null,
          rowCount: 10,
        },
      ],
      status: "completed",
      createdAt: "2026-12-24T00:00:00Z",
      contextScope: "chat",
      contextLabel: "",
      truncated: false,
      summary: null,
    },
  ]);
  assert.equal(restored[0].attachments?.length, 1);
  assert.equal(restored[0].attachments?.[0].filename, "sales.csv");
});
