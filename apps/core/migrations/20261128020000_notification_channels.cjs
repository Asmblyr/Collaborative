exports.up = async function (knex) {
  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_notification_preferences", (table) => {
      table
        .uuid("user_id")
        .primary()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("CASCADE");
      table.boolean("web_push_enabled").notNullable().defaultTo(true);
      table.boolean("browser_alerts_enabled").notNullable().defaultTo(true);
      table.boolean("hide_preview").notNullable().defaultTo(false);
      table.jsonb("categories").notNullable().defaultTo(knex.raw("'{}'::jsonb"));
      table
        .timestamp("updated_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
    });

  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_notification_push_subscriptions", (table) => {
      table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
      table
        .uuid("user_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("CASCADE");
      table.text("endpoint").notNullable();
      table.string("p256dh", 255).notNullable();
      table.string("auth", 128).notNullable();
      table.string("device_label", 120).nullable();
      table.string("user_agent", 256).nullable();
      table
        .timestamp("created_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.timestamp("last_used_at", { useTz: true }).nullable();
      table.string("last_error", 256).nullable();
      table.unique(["user_id", "endpoint"]);
      table.index(["user_id"]);
    });

  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_notification_deliveries", (table) => {
      table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
      table
        .uuid("notification_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_notifications")
        .onDelete("CASCADE");
      table
        .uuid("user_id")
        .notNullable()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("CASCADE");
      table.string("channel", 32).notNullable();
      table.uuid("target_id").nullable();
      table.string("status", 16).notNullable().defaultTo("pending");
      table.integer("attempts").notNullable().defaultTo(0);
      table
        .timestamp("next_attempt_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.string("last_error", 256).nullable();
      table
        .timestamp("created_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.timestamp("sent_at", { useTz: true }).nullable();
      table.index(["notification_id"]);
    });

  await knex.raw(
    `CREATE INDEX asmblyr_notification_deliveries_due_idx
     ON public.asmblyr_notification_deliveries (next_attempt_at ASC, id ASC)
     WHERE status = 'pending'`,
  );
};

exports.down = async function (knex) {
  await knex.raw(
    "DROP INDEX IF EXISTS public.asmblyr_notification_deliveries_due_idx",
  );
  await knex.schema
    .withSchema("public")
    .dropTableIfExists("asmblyr_notification_deliveries");
  await knex.schema
    .withSchema("public")
    .dropTableIfExists("asmblyr_notification_push_subscriptions");
  await knex.schema
    .withSchema("public")
    .dropTableIfExists("asmblyr_notification_preferences");
};
