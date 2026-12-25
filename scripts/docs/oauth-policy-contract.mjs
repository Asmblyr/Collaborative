const json = (schema) => ({ "application/json": { schema } });
const string = { type: "string" };
const strings = { type: "array", items: string };
const scopes = {
  ...strings,
  maxItems: 30,
  items: { ...string, maxLength: 160 },
};
const scopeLabels = {
  type: "object",
  additionalProperties: { ...string, maxLength: 120 },
};
const catalogApp = {
  type: "object",
  required: ["id", "name", "enabled", "audience", "scopes", "scopeLabels"],
  properties: {
    id: { ...string, format: "uuid" },
    name: string,
    enabled: { type: "boolean" },
    audience: string,
    scopes,
    scopeLabels,
  },
};
const appInput = {
  type: "object",
  additionalProperties: false,
  required: [
    "name",
    "description",
    "enabled",
    "clientType",
    "redirectUris",
    "userIds",
    "audience",
    "scopes",
  ],
  properties: {
    name: { ...string, maxLength: 120 },
    description: { ...string, maxLength: 1000 },
    enabled: { type: "boolean" },
    clientType: { enum: ["public", "confidential"] },
    redirectUris: { ...strings, minItems: 0, maxItems: 10 },
    userIds: { ...strings, maxItems: 1000 },
    accessMode: { enum: ["all", "selected", "domains"] },
    emailDomains: strings,
    audience: { ...string, maxLength: 2048 },
    scopes,
    scopeLabels,
    policyManaged: {
      type: "boolean",
      description:
        "Use assigned policies instead of user/domain rules. Omission preserves the existing value; defaults to false on creation.",
    },
    allowRefreshTokens: {
      type: "boolean",
      description:
        "Allow rotating refresh tokens for long-lived OIDC sessions. Omission preserves the existing value; defaults to false on creation.",
    },
    refreshTokenTtl: {
      type: "integer",
      minimum: 600,
      maximum: 2592000,
      description:
        "Absolute refresh token and grant lifetime in seconds (600–2592000). Omission preserves the existing value; defaults to 43200 (12 hours) on creation.",
    },
    requirePkce: {
      type: "boolean",
      description:
        "Require PKCE on authorization requests. Always true for public clients; confidential clients may disable it when required by legacy servers. Omission preserves the existing value; defaults to true on creation.",
    },
    resourceUri: {
      ...string,
      maxLength: 2048,
      description:
        "Canonical RFC 8707 protected resource URL (HTTPS, or HTTP on localhost). When set and audience is empty, audience defaults to resourceUri. Must be unique across applications.",
    },
    allowDynamicClients: {
      type: "boolean",
      description:
        "Opt this protected resource into DCR (/oauth/register) and SSRF-safe CIMD public PKCE clients. Requires resourceUri; allows empty redirectUris. Omission preserves the existing value; defaults to false on creation.",
    },
    dynamicRedirectSchemes: {
      ...strings,
      maxItems: 10,
      description:
        "Optional per-resource allowlist of custom desktop IDE URI schemes (for example, cursor or vscode) for dynamic/CIMD clients. Loopback HTTP callbacks are always allowed; external HTTPS callbacks are always rejected.",
    },
  },
};
const application = {
  ...appInput,
  additionalProperties: true,
  properties: {
    ...appInput.properties,
    id: { ...string, format: "uuid" },
    createdAt: { ...string, format: "date-time" },
  },
};
const response = (data) => ({
  description: "Success",
  content: json({ type: "object", required: ["data"], properties: { data } }),
});
const errors = {
  400: { description: "Invalid application or permission catalog" },
  401: { description: "Authentication required" },
  403: { description: "Human identity and settings access required" },
  default: { description: "Request or server error" },
};

export function oauthPolicyContract(key) {
  if (
    key === "GET /.well-known/oauth-authorization-server/oauth" ||
    key === "GET /oauth/.well-known/oauth-authorization-server"
  ) {
    return {
      servers: [
        { url: "http://localhost:3000" },
        { url: "http://localhost:3001" },
      ],
      description:
        "RFC 8414 OAuth 2.1 Authorization Server Metadata for the /oauth issuer, advertising /oauth/register (DCR), client_id_metadata_document_supported (CIMD), JWKS, and PKCE S256.",
      responses: {
        200: {
          description: "Authorization server metadata",
          content: json({
            type: "object",
            required: [
              "issuer",
              "authorization_endpoint",
              "token_endpoint",
              "jwks_uri",
              "registration_endpoint",
              "client_id_metadata_document_supported",
              "response_types_supported",
              "grant_types_supported",
              "code_challenge_methods_supported",
            ],
            properties: {
              issuer: string,
              authorization_endpoint: string,
              token_endpoint: string,
              jwks_uri: string,
              userinfo_endpoint: string,
              revocation_endpoint: string,
              registration_endpoint: string,
              client_id_metadata_document_supported: { type: "boolean" },
              response_types_supported: strings,
              response_modes_supported: strings,
              grant_types_supported: strings,
              token_endpoint_auth_methods_supported: strings,
              code_challenge_methods_supported: strings,
              scopes_supported: strings,
              authorization_response_iss_parameter_supported: {
                type: "boolean",
              },
            },
          }),
        },
      },
    };
  }
  if (
    key === "OPTIONS /.well-known/oauth-authorization-server/oauth" ||
    key === "OPTIONS /oauth/.well-known/oauth-authorization-server" ||
    key === "OPTIONS /oauth/register"
  ) {
    return {
      responses: {
        204: {
          description:
            "Public CORS preflight without credentials for OAuth discovery and dynamic client registration.",
        },
      },
    };
  }
  if (key === "POST /oauth/register") {
    const registrationRequest = {
      type: "object",
      required: ["redirect_uris"],
      properties: {
        client_name: { ...string, maxLength: 120 },
        redirect_uris: { ...strings, minItems: 1, maxItems: 8 },
        token_endpoint_auth_method: { const: "none" },
        grant_types: {
          type: "array",
          items: { enum: ["authorization_code", "refresh_token"] },
        },
        response_types: {
          type: "array",
          items: { const: "code" },
        },
      },
    };
    return {
      servers: [
        { url: "http://localhost:3000" },
        { url: "http://localhost:3001" },
      ],
      description:
        "Hardened RFC 7591 Dynamic Client Registration on /oauth. Enabled only when at least one enabled application has allowDynamicClients=true (403 otherwise). Accepts only public PKCE clients (token_endpoint_auth_method=none) with loopback HTTP or safe custom IDE URI scheme callbacks (external HTTPS redirects are rejected). Unused registrations expire after 24 hours (extended to 30 days on first authorization) and can authorize only against opted-in protected resources via RFC 8707 resource parameter.",
      requestBody: { required: true, content: json(registrationRequest) },
      responses: {
        201: {
          description: "Client registered",
          content: json({
            type: "object",
            required: [
              "client_id",
              "client_name",
              "redirect_uris",
              "grant_types",
              "response_types",
              "token_endpoint_auth_method",
              "client_id_issued_at",
            ],
            properties: {
              ...registrationRequest.properties,
              client_id: { ...string, format: "uuid" },
              client_id_issued_at: { type: "integer" },
            },
          }),
        },
        400: {
          description:
            "RFC 7591 error (invalid_client_metadata or invalid_redirect_uri)",
        },
        403: {
          description:
            "Dynamic client registration is not enabled for any application",
        },
        413: { description: "Payload exceeds 16 KiB limit" },
        429: { description: "Rate limited (temporarily_unavailable)" },
        503: { description: "Dynamic client registration capacity reached" },
      },
    };
  }
  if (key === "GET /policies/applications") {
    return {
      description:
        "Catalog of policy-managed OAuth applications, including disabled applications. Requires policies/read or policies/update. Contains no client secrets. Catalog permissions do not grant access by themselves.",
      responses: {
        200: response({ type: "array", items: catalogApp }),
        ...errors,
      },
    };
  }
  if (
    !["GET /oauth-apps", "POST /oauth-apps", "PUT /oauth-apps/:id"].includes(
      key,
    )
  )
    return undefined;
  const read = key.startsWith("GET ");
  return {
    description:
      "OAuth application configuration. policyManaged, allowRefreshTokens, and allowDynamicClients default to false; refreshTokenTtl defaults to 43200s (600–2592000); requirePkce defaults to true (always true for public clients); resourceUri defaults to empty; dynamicRedirectSchemes defaults to []. Omission on update preserves these fields and scopeLabels. Setting allowDynamicClients=true requires a unique HTTPS resourceUri and allows empty redirectUris (public PKCE clients). When resourceUri is set and audience is empty, audience defaults to resourceUri. Non-policy catalog scopes require an audience; policy-managed apps may omit audience for standard OIDC clients. In policy mode personal permissions are emitted in the ID token and /userinfo as groups, and in JWT access tokens as both groups and resource_access[audience].roles when audience is set. Changing audience, resourceUri, dynamic client settings, policy-management mode, or enabling refresh tokens resets consent and revokes active grants. Existing client type cannot change.",
    ...(!read
      ? { requestBody: { required: true, content: json(appInput) } }
      : {}),
    responses: {
      [key.startsWith("POST ") ? 201 : 200]: response(
        read
          ? { type: "array", items: application }
          : {
              type: "object",
              required: ["application"],
              properties: {
                application,
                clientSecret: {
                  ...string,
                  description:
                    "Returned once for a new confidential application",
                },
              },
            },
      ),
      ...errors,
    },
  };
}
