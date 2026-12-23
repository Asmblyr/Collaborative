import assert from "node:assert/strict";
import test from "node:test";
import { zipSync, strToU8 } from "fflate";
import { Readable } from "node:stream";
import { parseUploadedAttachment } from "../src/assistant/attachments/parse.js";
import {
  executeAggregateAttachment,
  executeInspectAttachment,
  executeQueryAttachmentRows,
} from "../src/assistant/attachments/tools.js";
import {
  buildTurnAttachmentPayload,
  supportsNativePdf,
} from "../src/assistant/attachments/model-payload.js";
import { providerConversation } from "../src/assistant/provider-step.js";
import type { AssistantAttachmentRow } from "../src/assistant/attachments/limits.js";
import type { FileStorage } from "../src/files/storage/types.js";
import type OpenAI from "openai";

function minimalPng(sizeBytes = 64): Buffer {
  const buf = Buffer.alloc(Math.max(32, sizeBytes), 0x42);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buf, 0);
  buf.write("IHDR", 12, "ascii");
  return buf;
}

function minimalPdf(text: string): Buffer {
  const escaped = text.replace(/([()\\])/g, "\\$1");
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET\n`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out));
    out += obj;
  }
  const xrefPos = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, "ascii");
}

function syntheticXlsx(): Buffer {
  const archive = zipSync({
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="Sales" sheetId="1" r:id="rId1"/></sheets>` +
        `</workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<sst>` +
        `<si><t>Region</t></si>` +
        `<si><t>Amount</t></si>` +
        `<si><t>Note</t></si>` +
        `<si><t>North</t></si>` +
        `<si><r><t>Sou</t></r><r><t>th</t></r></si>` +
        `</sst>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<worksheet><sheetData>` +
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>` +
        `<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>150.5</v></c><c r="C2" t="inlineStr"><is><t>A &amp; B</t></is></c></row>` +
        `<row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>249.5</v></c><c r="C3" t="b"><v>1</v></c></row>` +
        `</sheetData></worksheet>`,
    ),
  });
  return Buffer.from(archive);
}

function syntheticDocx(): Buffer {
  const archive = zipSync({
    "word/document.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<w:document><w:body>` +
        `<w:p><w:r><w:t>Contract &amp; Addendum</w:t></w:r></w:p>` +
        `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Budget</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>50000 &#8381;</w:t></w:r></w:p></w:tc></w:tr></w:tbl>` +
        `</w:body></w:document>`,
    ),
  });
  return Buffer.from(archive);
}

test("parseUploadedAttachment parses CSV with BOM, semicolons, quotes, and multiline cells", async () => {
  const csv = Buffer.from(
    `\uFEFFRegion;Amount;Comment\n` +
      `North;100;"First ""quoted""\nline"\n` +
      `South;250.5;Plain\n` +
      `North;50;\n`,
    "utf8",
  );
  const parsed = await parseUploadedAttachment(
    csv,
    { filename: "report.csv", mimeType: "text/csv" },
    false,
  );
  assert.equal(parsed.kind, "table");
  assert.equal(parsed.mimeType, "text/csv");
  assert.equal(parsed.meta.rowCount, 3);
  assert.deepEqual(parsed.meta.columns, ["Region", "Amount", "Comment"]);
  assert.deepEqual(parsed.structuredData?.sheets[0].rows[0], [
    "North",
    100,
    'First "quoted"\nline',
  ]);
  assert.equal(parsed.structuredData?.sheets[0].rows[2][2], null);
});

test("parseUploadedAttachment parses synthetic XLSX, DOCX, and PDF buffers", async () => {
  const xlsx = await parseUploadedAttachment(
    syntheticXlsx(),
    { filename: "sales.xlsx", mimeType: "application/octet-stream" },
    true,
  );
  assert.equal(xlsx.kind, "table");
  assert.equal(xlsx.meta.sheetCount, 1);
  assert.equal(xlsx.meta.rowCount, 2);
  assert.deepEqual(xlsx.structuredData?.sheets[0].rows, [
    ["North", 150.5, "A & B"],
    ["South", 249.5, true],
  ]);

  const docx = await parseUploadedAttachment(
    syntheticDocx(),
    { filename: "agreement.docx", mimeType: "application/octet-stream" },
    true,
  );
  assert.equal(docx.kind, "document");
  assert.match(docx.extractedText ?? "", /Contract & Addendum/);
  assert.match(docx.extractedText ?? "", /Budget\s+50000 ₽/);

  const pdf = await parseUploadedAttachment(
    minimalPdf("Quarterly revenue is 42000 USD"),
    { filename: "q4.pdf", mimeType: "application/pdf" },
    true,
  );
  assert.equal(pdf.kind, "document");
  assert.equal(pdf.meta.pageCount, 1);
  assert.match(pdf.extractedText ?? "", /Quarterly revenue is 42000 USD/);
});

test("parseUploadedAttachment enforces magic bytes, inline limits, and rejects unsafe formats & zip bombs", async () => {
  await assert.rejects(
    () =>
      parseUploadedAttachment(
        Buffer.from("<svg><script>alert(1)</script></svg>"),
        { filename: "evil.svg", mimeType: "image/svg+xml" },
        true,
      ),
    { statusCode: 400 },
  );

  await assert.rejects(
    () =>
      parseUploadedAttachment(
        Buffer.from("not actually a png"),
        { filename: "fake.png", mimeType: "image/png" },
        true,
      ),
    { statusCode: 400 },
  );

  await assert.rejects(
    () =>
      parseUploadedAttachment(
        minimalPng(),
        { filename: "screen.png", mimeType: "image/png" },
        false,
      ),
    { statusCode: 503 },
  );

  await assert.rejects(
    () =>
      parseUploadedAttachment(
        Buffer.from("a,b\n" + "1,2\n".repeat(60_000)),
        { filename: "big.csv", mimeType: "text/csv" },
        false,
      ),
    { statusCode: 413 },
  );

  // Highly compressible zip bomb (>24 MB uncompressed XML inside tiny zip).
  const bomb = Buffer.from(
    zipSync({
      "xl/workbook.xml": strToU8("<workbook/>"),
      "xl/worksheets/sheet1.xml": new Uint8Array(25 * 1024 * 1024).fill(0x20),
    }),
  );
  assert.ok(bomb.length < 200_000, "bomb zip should be small compressed");
  await assert.rejects(
    () =>
      parseUploadedAttachment(
        bomb,
        { filename: "bomb.xlsx", mimeType: "application/octet-stream" },
        true,
      ),
    { statusCode: 400 },
  );
});

test("attachment query and aggregate tools filter, sort, paginate, and aggregate accurately", async () => {
  const parsed = await parseUploadedAttachment(
    Buffer.from(
      "Region,Category,Amount\nNorth,SaaS,100\nNorth,Services,50\nSouth,SaaS,300\nSouth,SaaS,150\nWest,Support,\n",
    ),
    { filename: "deals.csv", mimeType: "text/csv" },
    false,
  );
  const row: AssistantAttachmentRow = {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "22222222-2222-4222-8222-222222222222",
    conversation_id: "33333333-3333-4333-8333-333333333333",
    storage: "inline",
    object_key: null,
    filename: "deals.csv",
    mime_type: "text/csv",
    kind: "table",
    size: 120,
    sha256: "abc",
    extracted_text: parsed.extractedText,
    structured_data: parsed.structuredData,
    meta: parsed.meta,
    status: "attached",
    created_at: new Date(),
    expires_at: null,
  };

  const inspected = executeInspectAttachment(row, {
    sheet: null,
    offset: 0,
    limit: 2,
  }) as { rows: unknown[]; hasMore: boolean; totalRows: number };
  assert.equal(inspected.totalRows, 5);
  assert.equal(inspected.rows.length, 2);
  assert.equal(inspected.hasMore, true);

  const queried = executeQueryAttachmentRows(row, {
    sheet: null,
    search: null,
    filters: [{ column: "Category", op: "eq", value: "SaaS" }],
    columns: ["Region", "Amount"],
    sortBy: "Amount",
    direction: "desc",
    offset: 0,
    limit: 10,
  }) as { matchedCount: number; rows: Record<string, unknown>[] };
  assert.equal(queried.matchedCount, 3);
  assert.deepEqual(queried.rows, [
    { Region: "South", Amount: 300 },
    { Region: "South", Amount: 150 },
    { Region: "North", Amount: 100 },
  ]);

  const aggregated = executeAggregateAttachment(row, {
    sheet: null,
    search: null,
    filters: [{ column: "Amount", op: "not_empty", value: null }],
    groupBy: ["Region"],
    metrics: [
      { op: "count", column: null, alias: "deals" },
      { op: "sum", column: "Amount", alias: "total" },
      { op: "avg", column: "Amount", alias: "average" },
    ],
    sortBy: "total",
    direction: "desc",
    limit: 10,
  }) as { groups: Record<string, unknown>[] };
  assert.deepEqual(aggregated.groups, [
    { Region: "South", deals: 2, total: 450, average: 225 },
    { Region: "North", deals: 2, total: 150, average: 75 },
  ]);
});

test("model payload routes native PDFs by provider and binary media does not trip 100 KB text limit", async () => {
  assert.equal(
    supportsNativePdf({
      api: "responses",
      baseURL: "https://api.openai.com/v1/",
    }),
    true,
  );
  assert.equal(
    supportsNativePdf({
      api: "chat-completions",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    }),
    true,
  );
  assert.equal(
    supportsNativePdf({
      api: "chat-completions",
      baseURL: "https://api.z.ai/api/paas/v4/",
    }),
    false,
  );

  // 120 KB raw PNG -> ~160 KB base64 (> 100 KB text limit).
  const bigPng = minimalPng(120 * 1024);
  const pdfBuf = minimalPdf("Hello PDF");
  const files = new Map<string, Buffer>([
    ["assistant-attachments/img", bigPng],
    ["assistant-attachments/doc", pdfBuf],
  ]);
  const storage: FileStorage = {
    id: "mem",
    async put() {},
    async get(key) {
      return Readable.from(files.get(key)!);
    },
    async delete() {},
  };
  const rows: AssistantAttachmentRow[] = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "u",
      conversation_id: "c",
      storage: "mem",
      object_key: "assistant-attachments/img",
      filename: "chart.png",
      mime_type: "image/png",
      kind: "image",
      size: bigPng.length,
      sha256: "h1",
      extracted_text: null,
      structured_data: null,
      meta: {},
      status: "attached",
      created_at: new Date(),
      expires_at: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "u",
      conversation_id: "c",
      storage: "mem",
      object_key: "assistant-attachments/doc",
      filename: "brief.pdf",
      mime_type: "application/pdf",
      kind: "document",
      size: pdfBuf.length,
      sha256: "h2",
      extracted_text: "Hello PDF",
      structured_data: null,
      meta: { pageCount: 1 },
      status: "attached",
      created_at: new Date(),
      expires_at: null,
    },
  ];

  const geminiPayload = await buildTurnAttachmentPayload(rows, storage, {
    api: "chat-completions",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  });
  assert.equal(geminiPayload.media.length, 2);
  assert.equal(geminiPayload.media[0].kind, "image");
  assert.equal(geminiPayload.media[1].kind, "pdf");

  const zaiPayload = await buildTurnAttachmentPayload(rows, storage, {
    api: "chat-completions",
    baseURL: "https://api.z.ai/api/paas/v4/",
  });
  assert.equal(zaiPayload.media.length, 1);
  assert.equal(zaiPayload.media[0].kind, "image");
  assert.match(zaiPayload.attachmentContext, /Hello PDF/);

  // Verify providerConversation succeeds without throwing assistant_context_limit for 160 KB base64 image.
  let capturedBody: unknown = null;
  const fakeClient = {
    responses: {
      create: async (params: unknown) => {
        capturedBody = params;
        return {
          id: "resp_1",
          status: "completed",
          output_text: "Looks great",
          output: [],
        };
      },
    },
  } as unknown as OpenAI;

  const conv = providerConversation(
    fakeClient,
    {
      apiKey: "k",
      baseURL: "https://api.openai.com/v1/",
      model: "gpt-5",
      api: "responses",
      zai: false,
      timeoutMs: 10000,
      maxOutputTokens: 1000,
      reasoningOptions: [],
      defaultEffort: null,
      thinking: "unsupported",
      defaultThinking: false,
    },
    {
      messages: [
        {
          role: "user",
          content: "Analyze these files",
          attachmentContext: geminiPayload.attachmentContext,
          media: geminiPayload.media,
        },
      ],
      reasoningEffort: null,
      thinking: false,
    },
    "System instructions",
    [],
    new AbortController().signal,
  );
  const step = await conv.next();
  assert.equal(step.content, "Looks great");
  const input = (capturedBody as { input: { content: { type: string }[] }[] })
    .input;
  assert.deepEqual(
    input[0].content.map((part) => part.type),
    ["input_text", "input_image", "input_file"],
  );
});
