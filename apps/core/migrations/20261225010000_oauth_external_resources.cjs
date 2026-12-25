exports.up = async function (knex) {
  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_apps", (table) => {
      table.text("resource_uri").nullable();
      table.boolean("allow_dynamic_clients").notNullable().defaultTo(false);
      table
        .jsonb("dynamic_redirect_schemes")
        .notNullable()
        .defaultTo(knex.raw("'[]'::jsonb"));
    });

  await knex.raw(`
    CREATE UNIQUE INDEX asmblyr_oauth_apps_resource_uri_unique
      ON public.asmblyr_oauth_apps (resource_uri)
      WHERE resource_uri IS NOT NULL
  `);

  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_apps
    ADD CONSTRAINT asmblyr_oauth_apps_dynamic_resource_check
      CHECK (
        allow_dynamic_clients = false OR
        (resource_uri IS NOT NULL AND length(btrim(resource_uri)) > 0)
      ),
    ADD CONSTRAINT asmblyr_oauth_apps_dynamic_schemes_array_check
      CHECK (jsonb_typeof(dynamic_redirect_schemes) = 'array')
  `);

  await knex.schema
    .withSchema("public")
    .createTable("asmblyr_oauth_dynamic_clients", (table) => {
      table.text("client_id").primary();
      table.text("kind").notNullable();
      table.text("client_name").notNullable();
      table.jsonb("redirect_uris").notNullable();
      table
        .jsonb("grant_types")
        .notNullable()
        .defaultTo(knex.raw("'[\"authorization_code\",\"refresh_token\"]'::jsonb"));
      table
        .timestamp("created_at", { useTz: true })
        .notNullable()
        .defaultTo(knex.fn.now());
      table.timestamp("last_used_at", { useTz: true }).nullable();
      table.timestamp("expires_at", { useTz: true }).notNullable().index();
      table.check("kind IN ('dcr', 'cimd')");
    });

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_consents", (table) => {
      table.boolean("static_consented").notNullable().defaultTo(true);
    });

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_grants", (table) => {
      table.text("client_id").nullable().index();
    });

  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_state
    ALTER COLUMN client_id TYPE text USING client_id::text
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    LOCK TABLE
      public.asmblyr_oauth_apps,
      public.asmblyr_oauth_dynamic_clients,
      public.asmblyr_oauth_consents,
      public.asmblyr_oauth_grants,
      public.asmblyr_oauth_state
    IN ACCESS EXCLUSIVE MODE
  `);

  const configuredApp = await knex("public.asmblyr_oauth_apps")
    .whereNotNull("resource_uri")
    .orWhere({ allow_dynamic_clients: true })
    .orWhereRaw("dynamic_redirect_schemes <> '[]'::jsonb")
    .first("id");
  const dynamicClient = await knex("public.asmblyr_oauth_dynamic_clients").first(
    "client_id",
  );
  const dynamicConsent = await knex("public.asmblyr_oauth_consents")
    .where({ static_consented: false })
    .first("id");
  const dynamicGrant = await knex("public.asmblyr_oauth_grants as g")
    .join("public.asmblyr_oauth_consents as c", "c.id", "g.consent_id")
    .whereNotNull("g.client_id")
    .whereRaw("g.client_id <> c.app_id::text")
    .first("g.grant_hash");
  const nonUuidState = await knex("public.asmblyr_oauth_state")
    .whereNotNull("client_id")
    .whereRaw(
      "client_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'",
    )
    .first("id_hash");

  if (
    configuredApp ||
    dynamicClient ||
    dynamicConsent ||
    dynamicGrant ||
    nonUuidState
  ) {
    throw new Error(
      "Cannot discard configured external OAuth resources or dynamic clients",
    );
  }

  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_state
    ALTER COLUMN client_id TYPE uuid USING client_id::uuid
  `);

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_grants", (table) => {
      table.dropColumn("client_id");
    });

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_consents", (table) => {
      table.dropColumn("static_consented");
    });

  await knex.schema
    .withSchema("public")
    .dropTable("asmblyr_oauth_dynamic_clients");

  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_apps
    DROP CONSTRAINT IF EXISTS asmblyr_oauth_apps_dynamic_resource_check,
    DROP CONSTRAINT IF EXISTS asmblyr_oauth_apps_dynamic_schemes_array_check
  `);

  await knex.raw(`
    DROP INDEX IF EXISTS public.asmblyr_oauth_apps_resource_uri_unique
  `);

  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_apps", (table) => {
      table.dropColumn("dynamic_redirect_schemes");
      table.dropColumn("allow_dynamic_clients");
      table.dropColumn("resource_uri");
    });
};
