exports.up = async function (knex) {
  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_plugin_setting_secrets", (table) => {
      table.string("plugin_name", 160).notNullable();
      table.string("secret_key", 64).notNullable();
      table.jsonb("ciphertext").notNullable();
      table
        .uuid("updated_by")
        .nullable()
        .references("id")
        .inTable("public.asmblyr_users")
        .onDelete("SET NULL");
      table
        .timestamp("updated_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.primary(["plugin_name", "secret_key"]);
    });
};

exports.down = async function (knex) {
  await knex.schema
    .withSchema("public")
    .dropTableIfExists("asmblyr_plugin_setting_secrets");
};
