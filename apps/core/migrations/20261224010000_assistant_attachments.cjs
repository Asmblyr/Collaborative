exports.up = async (knex) => {
  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_assistant_attachments", (table) => {
      table.uuid("id").primary();
      table
        .uuid("user_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("CASCADE");
      table
        .uuid("conversation_id")
        .nullable()
        .references("id")
        .inTable("public.asmblyr_assistant_conversations")
        .onDelete("CASCADE");
      table.text("storage").notNullable();
      table.text("object_key").nullable();
      table.text("filename").notNullable();
      table.text("mime_type").notNullable();
      table.text("kind").notNullable();
      table.bigInteger("size").notNullable();
      table.text("sha256").notNullable();
      table.text("extracted_text").nullable();
      table.jsonb("structured_data").nullable();
      table.jsonb("meta").notNullable().defaultTo("{}");
      table.text("status").notNullable().defaultTo("draft");
      table
        .timestamp("created_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.timestamp("expires_at", { useTz: true }).nullable();

      table.check("kind IN ('image', 'table', 'document')");
      table.check("status IN ('uploading', 'draft', 'attached', 'failed')");
      table.check("size > 0");
      table.index(
        ["conversation_id", "created_at"],
        "asmblyr_assistant_attachments_conversation_idx",
      );
      table.index(
        ["user_id", "status", "expires_at"],
        "asmblyr_assistant_attachments_user_status_idx",
      );
    });

  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_assistant_message_attachments", (table) => {
      table
        .uuid("message_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_assistant_messages")
        .onDelete("CASCADE");
      table
        .uuid("attachment_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_assistant_attachments")
        .onDelete("CASCADE");
      table.integer("position").notNullable().defaultTo(0);
      table.primary(["message_id", "attachment_id"]);
      table.index(
        ["attachment_id"],
        "asmblyr_assistant_message_attachments_attachment_idx",
      );
    });
};

exports.down = async (knex) => {
  const existing = await knex("public.asmblyr_assistant_attachments").first(
    "id",
  );
  if (existing) {
    throw new Error("Refusing to remove assistant attachments.");
  }
  await knex.schema
    .withSchema("public")
    .dropTable("asmblyr_assistant_message_attachments");
  await knex.schema
    .withSchema("public")
    .dropTable("asmblyr_assistant_attachments");
};
