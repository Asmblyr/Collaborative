exports.up = async function (knex) {
  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_notifications", (table) => {
      table.string("category", 32).notNullable().defaultTo("comment");
      table.string("title", 160).nullable();
      table
        .uuid("actor_id")
        .nullable()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("SET NULL");
      table.jsonb("card").nullable();
      table.jsonb("action_bindings").nullable();
      table.string("panel_id", 64).nullable().alter();
      table.string("target_id", 128).nullable().alter();
      table.index(["source", "event_id"], "asmblyr_notifications_source_event_idx");
    });

  await knex.raw(
    `CREATE INDEX asmblyr_notifications_unread_idx
     ON public.asmblyr_notifications (user_id, created_at DESC, id DESC)
     WHERE read_at IS NULL`,
  );
};

exports.down = async function (knex) {
  await knex.raw("DROP INDEX IF EXISTS public.asmblyr_notifications_unread_idx");

  await knex("public.asmblyr_notifications")
    .whereNull("panel_id")
    .update({ panel_id: "" });
  await knex("public.asmblyr_notifications")
    .whereNull("target_id")
    .update({ target_id: "" });

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_notifications", (table) => {
      table.dropIndex(
        ["source", "event_id"],
        "asmblyr_notifications_source_event_idx",
      );
      table.string("panel_id", 64).notNullable().alter();
      table.string("target_id", 128).notNullable().alter();
      table.dropColumn("action_bindings");
      table.dropColumn("card");
      table.dropColumn("actor_id");
      table.dropColumn("title");
      table.dropColumn("category");
    });
};
