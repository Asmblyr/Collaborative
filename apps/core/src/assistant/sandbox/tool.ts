import type { Knex } from "knex";
import type { ToolDefinition } from "../../tools/tool-definitions.js";
import { parseId } from "../../policies/validation.js";
import { InputError } from "../../shared/input.js";
import { loadOwnedAttachment } from "../attachments/service.js";
import type { TableCellValue } from "../attachments/limits.js";
import { executeQuickJsCalculation, SandboxExecutionError } from "./quickjs.js";

export const sandboxToolDefinition: ToolDefinition = {
  name: "run_calculation",
  description:
    "Execute pure JavaScript inside an isolated QuickJS-WASM sandbox (32 MB RAM, 2s timeout, no network/filesystem/env) for exact arithmetic, financial/percentage formulas, currency conversion, date math, deduplication, or custom transformations over numbers, JSON data, or an attached table/document in this conversation. Read inputs from global INPUT ({ data, table, document }) and return a JSON-serializable result (either a single expression or a script ending with `return ...`).",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      code: {
        type: "string",
        minLength: 1,
        maxLength: 8000,
        description:
          "Pure JavaScript expression or script body (use `return ...` for multi-statement scripts). Access inputs via `INPUT`.",
      },
      dataJson: {
        type: ["string", "null"],
        maxLength: 100000,
        description:
          "Optional JSON-encoded payload exposed as `INPUT.data`, or null.",
      },
      attachmentId: {
        type: ["string", "null"],
        maxLength: 64,
        description:
          "Optional attached file UUID from this conversation to load into `INPUT.table` (CSV/TSV/XLSX) or `INPUT.document` (text/PDF/DOCX), or null.",
      },
      sheet: {
        type: ["string", "null"],
        maxLength: 80,
        description:
          "Optional worksheet name when attachmentId points to a multi-sheet table, or null.",
      },
    },
    required: ["code", "dataJson", "attachmentId", "sheet"],
  },
};

export const sandboxToolNames = new Set([sandboxToolDefinition.name]);

export async function executeRunCalculation(
  db: Knex,
  ownerId: string,
  conversationId: string | null,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<object> {
  if (typeof args.code !== "string" || !args.code.trim()) {
    throw new InputError("Expected non-empty JavaScript code");
  }

  let data: unknown = null;
  if (typeof args.dataJson === "string" && args.dataJson.trim()) {
    try {
      data = JSON.parse(args.dataJson);
    } catch {
      throw new InputError("dataJson must be valid JSON");
    }
  } else if (args.dataJson !== null && args.dataJson !== undefined) {
    throw new InputError("dataJson must be a JSON string or null");
  }

  let table: Record<string, unknown> | null = null;
  let document: Record<string, unknown> | null = null;
  if (typeof args.attachmentId === "string" && args.attachmentId.trim()) {
    if (!conversationId) {
      throw new InputError("Attachments require an active saved conversation");
    }
    const attachmentId = parseId(args.attachmentId.trim());
    const row = await loadOwnedAttachment(
      db,
      ownerId,
      conversationId,
      attachmentId,
    );
    if (!row) {
      throw new InputError("Attachment not found in this conversation");
    }
    if (row.kind === "table" && row.structured_data?.sheets?.length) {
      const requestedSheet =
        typeof args.sheet === "string" && args.sheet.trim()
          ? args.sheet.trim()
          : null;
      const selected = requestedSheet
        ? row.structured_data.sheets.find(
            (s) => s.name.toLowerCase() === requestedSheet.toLowerCase(),
          )
        : row.structured_data.sheets[0];
      if (!selected) {
        const names = row.structured_data.sheets.map((s) => s.name).join(", ");
        throw new InputError(
          `Unknown sheet "${requestedSheet}". Available sheets: ${names}`,
        );
      }
      const rows = selected.rows.map((cells) => {
        const record: Record<string, TableCellValue> = {};
        for (let i = 0; i < selected.columns.length; i++) {
          record[selected.columns[i]] = cells[i] ?? null;
        }
        return record;
      });
      table = {
        attachmentId: row.id,
        filename: row.filename,
        sheet: selected.name,
        sheets: row.structured_data.sheets.map((s) => s.name),
        columns: selected.columns,
        totalRows: selected.totalRows,
        parsedRows: selected.rows.length,
        truncated: selected.truncated,
        rows,
      };
    } else if (row.kind === "document") {
      document = {
        attachmentId: row.id,
        filename: row.filename,
        mimeType: row.mime_type,
        text: row.extracted_text ?? "",
        ...(row.meta?.pageCount !== undefined
          ? { pageCount: row.meta.pageCount }
          : {}),
        truncated: Boolean(row.meta?.truncated),
      };
    } else {
      throw new InputError(
        "Image attachments cannot be loaded into run_calculation; only tables and text documents are supported",
      );
    }
  } else if (args.attachmentId !== null && args.attachmentId !== undefined) {
    throw new InputError("attachmentId must be a UUID string or null");
  }

  try {
    return await executeQuickJsCalculation({
      code: args.code,
      input: { data, table, document },
      signal,
    });
  } catch (error) {
    if (error instanceof SandboxExecutionError) {
      return {
        code: error.code,
        error: error.message,
        hint: error.hint,
      };
    }
    throw error;
  }
}
