exports.up = async function (knex) {
  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_apps", (table) => {
      table.boolean("allow_refresh_tokens").notNullable().defaultTo(false);
      table.integer("refresh_token_ttl").notNullable().defaultTo(43200);
      table.boolean("require_pkce").notNullable().defaultTo(true);
    });
  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_apps
    ADD CONSTRAINT asmblyr_oauth_apps_refresh_ttl_check
      CHECK (refresh_token_ttl >= 600 AND refresh_token_ttl <= 2592000),
    ADD CONSTRAINT asmblyr_oauth_apps_public_pkce_check
      CHECK (client_type = 'confidential' OR require_pkce = true)
  `);
};

exports.down = async function (knex) {
  await knex.raw(
    "LOCK TABLE public.asmblyr_oauth_apps IN ACCESS EXCLUSIVE MODE",
  );
  const configured = await knex("public.asmblyr_oauth_apps")
    .where({ allow_refresh_tokens: true })
    .orWhere("refresh_token_ttl", "<>", 43200)
    .orWhere({ require_pkce: false })
    .orWhere((query) =>
      query
        .where({ policy_managed: true, audience: "" })
        .whereRaw("scopes <> '[]'::jsonb"),
    )
    .first("id");
  if (configured) {
    throw new Error("Cannot discard configured OIDC client settings");
  }
  await knex.raw(`
    ALTER TABLE public.asmblyr_oauth_apps
    DROP CONSTRAINT IF EXISTS asmblyr_oauth_apps_refresh_ttl_check,
    DROP CONSTRAINT IF EXISTS asmblyr_oauth_apps_public_pkce_check
  `);
  await knex.schema
    .withSchema("public")
    .alterTable("asmblyr_oauth_apps", (table) => {
      table.dropColumn("require_pkce");
      table.dropColumn("refresh_token_ttl");
      table.dropColumn("allow_refresh_tokens");
    });
};
