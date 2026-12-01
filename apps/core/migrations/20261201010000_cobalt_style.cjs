const constraint = "asmblyr_user_preferences_style_check";

exports.up = async function (knex) {
  await knex.raw(
    `ALTER TABLE public.asmblyr_user_preferences DROP CONSTRAINT IF EXISTS ${constraint}`,
  );
  await knex.raw(
    `ALTER TABLE public.asmblyr_user_preferences ADD CONSTRAINT ${constraint} CHECK (style IN ('neutral', 'ocean', 'coral', 'cobalt'))`,
  );
};

exports.down = async function (knex) {
  const saved = await knex("asmblyr_user_preferences")
    .withSchema("public")
    .where({ style: "cobalt" })
    .first("user_id");
  if (saved) {
    throw new Error("Refusing to discard saved cobalt style preferences");
  }
  await knex.raw(
    `ALTER TABLE public.asmblyr_user_preferences DROP CONSTRAINT IF EXISTS ${constraint}`,
  );
  await knex.raw(
    `ALTER TABLE public.asmblyr_user_preferences ADD CONSTRAINT ${constraint} CHECK (style IN ('neutral', 'ocean', 'coral'))`,
  );
};
