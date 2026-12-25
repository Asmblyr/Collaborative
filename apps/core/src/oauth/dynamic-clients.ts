import { randomUUID } from "node:crypto";
import type { Knex } from "knex";
import type { ClientMetadata } from "oidc-provider";
import { MAX_REFRESH_TOKEN_TTL } from "./input.js";
import {
  DynamicClientError,
  validateDynamicRedirectUri,
} from "./resource-uri.js";
import { validateCimdClientId } from "./cimd.js";
import { fetchCimdDocument, type CimdFetchOptions } from "./cimd-fetch.js";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ALLOWED_GRANT_TYPES = new Set(["authorization_code", "refresh_token"]);
const DCR_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface DynamicClientRow {
  client_id: string;
  kind: "dcr" | "cimd";
  client_name: string;
  redirect_uris: string[];
  created_at: Date;
  last_used_at: Date | null;
  expires_at: Date;
}

export interface ParsedDcrRequest {
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
}

export interface DcrRegistrationResponse {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: "none";
  client_id_issued_at: number;
}

export function parseDcrRequest(body: unknown): ParsedDcrRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "Registration payload must be a JSON object",
    );
  }

  const input = body as Record<string, unknown>;

  let clientName = "MCP client";
  if (input.client_name !== undefined) {
    if (
      typeof input.client_name !== "string" ||
      input.client_name.length > 120 ||
      CONTROL_CHARS.test(input.client_name)
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "client_name must be a valid string up to 120 characters",
      );
    }
    const trimmed = input.client_name.trim();
    if (!trimmed) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "client_name must not be empty",
      );
    }
    clientName = trimmed;
  }

  if (
    input.token_endpoint_auth_method !== undefined &&
    input.token_endpoint_auth_method !== "none"
  ) {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "Only public clients (token_endpoint_auth_method=none) are supported",
    );
  }

  if (
    !Array.isArray(input.redirect_uris) ||
    !input.redirect_uris.length ||
    input.redirect_uris.length > 8
  ) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "redirect_uris must contain between 1 and 8 URIs",
    );
  }

  const redirectUris = [
    ...new Set(
      input.redirect_uris.map((uri) => validateDynamicRedirectUri(uri).uri),
    ),
  ];

  let grantTypes = ["authorization_code", "refresh_token"];
  if (input.grant_types !== undefined) {
    if (
      !Array.isArray(input.grant_types) ||
      !input.grant_types.length ||
      input.grant_types.some(
        (grant) => typeof grant !== "string" || !ALLOWED_GRANT_TYPES.has(grant),
      ) ||
      !input.grant_types.includes("authorization_code")
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "grant_types must include authorization_code and only supported grants",
      );
    }
    grantTypes = [...new Set(input.grant_types as string[])];
  }

  let responseTypes = ["code"];
  if (input.response_types !== undefined) {
    if (
      !Array.isArray(input.response_types) ||
      input.response_types.length !== 1 ||
      input.response_types[0] !== "code"
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "response_types must be ['code']",
      );
    }
    responseTypes = ["code"];
  }

  return {
    clientName,
    redirectUris,
    grantTypes,
    responseTypes,
  };
}

export class OAuthDynamicClients {
  constructor(
    private readonly db: Knex,
    private readonly cimdOptions: CimdFetchOptions = {},
  ) {}

  async register(body: unknown): Promise<DcrRegistrationResponse> {
    const parsed = parseDcrRequest(body);
    const clientId = randomUUID();
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + DCR_TTL_MS);

    await this.db("public.asmblyr_oauth_dynamic_clients").insert({
      client_id: clientId,
      kind: "dcr",
      client_name: parsed.clientName,
      redirect_uris: JSON.stringify(parsed.redirectUris),
      created_at: issuedAt,
      expires_at: expiresAt,
    });

    return {
      client_id: clientId,
      client_name: parsed.clientName,
      redirect_uris: parsed.redirectUris,
      grant_types: parsed.grantTypes,
      response_types: parsed.responseTypes,
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(issuedAt.getTime() / 1000),
    };
  }

  async row(
    clientId: string,
    database: Knex = this.db,
  ): Promise<DynamicClientRow | undefined> {
    if (!clientId || clientId.length > 2048) {
      return undefined;
    }

    return database<DynamicClientRow>("public.asmblyr_oauth_dynamic_clients")
      .where({ client_id: clientId })
      .where("expires_at", ">", database.fn.now())
      .first();
  }

  async hasDynamicResourceApp(database: Knex = this.db): Promise<boolean> {
    const row = await database("public.asmblyr_oauth_apps")
      .where({ enabled: true, allow_dynamic_clients: true })
      .first("id");
    return Boolean(row);
  }

  async find(clientId: string): Promise<DynamicClientRow | undefined> {
    const existing = await this.row(clientId);
    if (existing) {
      return existing;
    }

    if (!clientId.startsWith("https://")) {
      return undefined;
    }

    if (!(await this.hasDynamicResourceApp())) {
      return undefined;
    }

    if (!validateCimdClientId(clientId)) {
      return undefined;
    }

    let fetched;
    try {
      fetched = await fetchCimdDocument(clientId, this.cimdOptions);
    } catch {
      return undefined;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + fetched.ttlSeconds * 1000);
    const values = {
      client_id: fetched.clientId,
      kind: "cimd" as const,
      client_name: fetched.clientName,
      redirect_uris: JSON.stringify(fetched.redirectUris),
      created_at: now,
      expires_at: expiresAt,
    };

    await this.db("public.asmblyr_oauth_dynamic_clients")
      .insert(values)
      .onConflict("client_id")
      .merge({
        kind: values.kind,
        client_name: values.client_name,
        redirect_uris: values.redirect_uris,
        expires_at: values.expires_at,
      });

    return {
      client_id: fetched.clientId,
      kind: "cimd",
      client_name: fetched.clientName,
      redirect_uris: fetched.redirectUris,
      created_at: now,
      last_used_at: null,
      expires_at: expiresAt,
    };
  }

  async client(clientId: string): Promise<ClientMetadata | undefined> {
    const row = await this.find(clientId);
    if (!row) {
      return undefined;
    }

    return {
      client_id: row.client_id,
      client_name: row.client_name,
      application_type: "native",
      redirect_uris: row.redirect_uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      id_token_signed_response_alg: "RS256",
      require_pkce: true,
      refresh_token_ttl: MAX_REFRESH_TOKEN_TTL,
      asmblyr_dynamic: true,
    };
  }

  async touchLastUsed(
    clientId: string,
    database: Knex = this.db,
  ): Promise<void> {
    await database("public.asmblyr_oauth_dynamic_clients")
      .where({ client_id: clientId })
      .update({ last_used_at: database.fn.now() });
  }
}
