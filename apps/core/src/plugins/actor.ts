import type {
  EndpointActor,
  PluginCapability,
} from "@asmblyr-collaborative/kit";
import type { Knex } from "knex";
import type { Principal } from "../auth/principal.js";

export async function pluginActor(
  database: Knex,
  principal: Principal,
  capabilities: readonly PluginCapability[] = ["identity.profile"],
): Promise<EndpointActor> {
  const wantProfile = capabilities.includes("identity.profile");
  const wantPolicies = capabilities.includes("identity.policies");
  const wantEmail =
    capabilities.includes("identity.email") && principal.kind === "user";

  let displayName: string | undefined;
  let email: string | undefined;

  if (wantProfile || wantEmail) {
    const table =
      principal.kind === "user" ? "asmblyr_users" : "asmblyr_service_accounts";
    const columns =
      principal.kind === "user"
        ? ["display_name", "first_name", "last_name", "email"]
        : ["name"];
    const row = await database(table)
      .withSchema("public")
      .where({ id: principal.id })
      .first<Record<string, string | null>>(...columns);

    if (wantProfile) {
      const name =
        principal.kind === "user"
          ? row?.display_name ||
            [row?.first_name, row?.last_name].filter(Boolean).join(" ") ||
            row?.email
          : row?.name;
      if (typeof name === "string" && name) {
        displayName = name;
      }
    }

    if (wantEmail && typeof row?.email === "string" && row.email.trim()) {
      email = row.email.trim().toLowerCase();
    }
  }

  let policyIds: readonly string[] | undefined;
  if (wantPolicies) {
    const table =
      principal.kind === "user"
        ? "asmblyr_user_policies"
        : "asmblyr_service_policies";
    const owner = principal.kind === "user" ? "user_id" : "service_id";
    const rows = await database(table)
      .withSchema("public")
      .where({ [owner]: principal.id })
      .orderBy("policy_id", "asc")
      .pluck<string[]>("policy_id");
    policyIds = Object.freeze(rows);
  }

  return Object.freeze({
    id: principal.id,
    kind: principal.kind,
    ...(displayName ? { displayName } : {}),
    ...(wantPolicies ? { policyIds, superuser: principal.superuser } : {}),
    ...(email ? { email } : {}),
  });
}
