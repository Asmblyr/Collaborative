<a id="сервисы-федерации-и-oauth-приложения"></a>

# Services, federations, and OAuth applications

<a id="сервисные-аккаунты"></a>

## Service accounts

Assign policies to a service account. A key secret is shown once; only its hash is stored. `POST /auth/service-token` exchanges it for a Bearer token lasting up to 15 minutes, without refresh. Subsequent requests check key revocation and account status.

Each key shows issuance time, expiry, last activity, and API request count. Activity includes successful key-to-token exchange and HTTP requests with a successfully validated token from that key. The count increments once per such HTTP request, even if permissions later reject the operation. Token issuance, invalid/expired/revoked tokens, requests without service-token verification, and federated tokens are excluded.

Statistics load when opening the account; activity predating their introduction is not reconstructed. `GET /service-accounts/:id` and key-issuance responses contain `createdAt`, `lastUsedAt` (last exchange), `lastActivityAt`, and `requestCount`. The counter is a decimal string preserving PostgreSQL bigint precision. New keys start at `"0"`. Migration seeds old keys' activity from their known exchange time and leaves counters at zero. Revocation and disabling preserve statistics; rollback refuses to discard recorded statistics.

Viewing requires services/read or update; changes require services/update. For managers, all current and requested service policies must belong to their personal delegation set. Keys and federation changes use the same check. A service with a protected policy is read-only. See [bounded delegation](./access.md#bounded-policy-delegation).

Service tokens use data permissions, not human settings/profile access. Reducing a manager's allowed set does not automatically revoke previously issued keys; administrators revoke them separately.

## GitLab CI federation

The supported issuer is `https://gitlab.com`. Checks cover RS256, issuer, audience, subject, project/job-project ID and path, protected branch, validity times, and jti. Merge-request pipelines are rejected. A database jti hash blocks assertion replay.

This signs a service into Collaborative; it is not a general catalog of OIDC issuers. Core's Yandex Object Storage federation is separate infrastructure-account configuration.

<a id="asmblyr-как-oauth-oidc-provider"></a>

## Collaborative as an OAuth/OIDC provider

The OAuth section creates applications that let external services authenticate through a Collaborative account. The base profile is fixed: ID, email, name, and optional picture, included directly in the ID token and `/oauth/me` (`/userinfo`). Admission can use configured user/email-domain rules or allow all eligible users.

Confidential applications authenticate with a generated client secret using either `client_secret_basic` or `client_secret_post`. PKCE (`S256`) is always enforced for public applications and enabled by default for confidential applications; confidential applications can set `requirePkce: false` when integrating with server-side clients that do not send PKCE (for example, OpenBao `auth/oidc`).

Long-lived sessions are opt-in per application (`allowRefreshTokens`, default `false`). When enabled, the provider issues rotating refresh tokens (`rotateRefreshToken: true`) with an absolute grant lifetime configured by `refreshTokenTtl` (600–2,592,000 seconds, default 43,200 seconds / 12 hours). Refresh token replay revokes the entire grant. Every refresh rechecks application eligibility, user status, consent, and active policy grants, so revoking access or removing a policy takes effect within the 5-minute ID/access token TTL.

Consent is stored per user/application. Existing grants avoid repeated consent for already approved scopes. Users can revoke applications in their profile, immediately invalidating active grants and refresh tokens. Application OAuth tokens are not Core API tokens.

`oidc-provider` serves `/oauth/*`. Obtain protocol endpoints from discovery, not the static REST matrix. Administrative `/oauth-apps` and `/oauth-interactions` routes are documented separately.

<a id="доступ-через-политики"></a>

### Policy-managed access

Enable Manage access through policies on the application's Access tab. On Integration, configure the permission catalog: a technical service value and a readable editor label. The catalog itself grants nothing. Leave Audience empty for standard OIDC clients that validate the ID token (such as Kubernetes, Headlamp, Argo CD, OpenBao, or `oauth2-proxy`); set Audience only when the service validates JWT access tokens (such as LavinMQ).

In a policy's Applications tab, allow sign-in, select permissions, and assign the policy to users. User policies combine grants. Without a matching policy, sign-in is denied even to a Collaborative superuser.

While this mode is enabled, old user/domain admission rules do not participate. Disabling it restores those rules; policy assignments remain stored but unused. Review the previous admission mode before switching off. Existing applications keep their behavior: migration does not enable policy management automatically.

In policy mode, the application requests standard OIDC scopes (`openid profile email`, optionally `groups`, and `offline_access` when refresh tokens are enabled). Core emits personal roles in two places:

- In the **ID token** and **`/userinfo`** as a flat `groups` array (always present in policy mode, even when empty `[]`).
- When **Audience** is configured, also in the signed JWT **access token** (both `groups` and `resource_access[audience].roles`):

```json
{
  "aud": "lavinmq",
  "scope": "openid profile email",
  "groups": ["lavinmq.tag:monitoring"],
  "resource_access": {
    "lavinmq": { "roles": ["lavinmq.tag:monitoring"] }
  }
}
```

For standard OIDC clients (Kubernetes `AuthenticationConfiguration`, Argo CD, OpenBao `auth/oidc`, Headlamp, `oauth2-proxy`), configure `groups` as the groups claim and leave Audience empty. For LavinMQ, set `resource_server_id = lavinmq`, `audience = lavinmq`, `verify_aud = true`, and `mgmt_scopes = openid profile email`. Remove shared service scopes from the sign-in request. Management tags and vhost/resource permissions follow separate LavinMQ rules.

Consent displays personal permission labels. Adding rights requires new consent. If rights change while confirmation is open, Core returns 409; restart sign-in to review current rights. Code exchange and refresh token exchange recheck access and intersect current rights with consented rights, preventing a pending sign-in or existing refresh token from receiving newly added permissions while immediately dropping revoked ones.

Changes apply when issuing or refreshing a token. External services may accept an existing JWT until expiry, five minutes, and manage active connections under their own rules. LavinMQ users remain OAuth identities; local broker accounts are not created.

Application REST fields include `policyManaged` (default `false`), `scopes` (catalog), `scopeLabels` (value → label), `allowRefreshTokens` (default `false`), `refreshTokenTtl` (600–2,592,000 seconds, default `43200`), and `requirePkce` (default `true`; always `true` for public clients). Omitting these optional fields on update preserves them. Removing a catalog value removes policy assignments for it; adding it back does not restore old grants. Changing Audience, policy-management mode, or enabling refresh tokens resets consent.

A local LavinMQ example is available. Its live test requires a running container and is not part of the ordinary full suite. Localhost HTTP allowances are not production settings: external issuers need HTTPS, persistent signing keys, and correct proxy/origin configuration.

<a id="внешние-mcp-серверы-и-защищённые-ресурсы"></a>

### External MCP servers and OAuth 2.1 protected resources

An OAuth application can also represent an external OAuth 2.1 Protected Resource (such as an external MCP server or internal API) authenticated via Quorum's `/oauth` issuer using **RFC 8707** Resource Indicators, hardened **RFC 7591** Dynamic Client Registration (DCR), and SSRF-safe **Client ID Metadata Documents (CIMD)**.

Configure these fields on the application's **Integration** tab (or via `POST/PUT /oauth-apps`):

- **`resourceUri`** — canonical HTTPS URL of the protected resource (HTTP allowed only on `localhost`, `127.0.0.1`, `[::1]`; no credentials, query, fragment, or wildcards; unique across applications). If `audience` is left empty, it defaults to `resourceUri`.
- **`allowDynamicClients`** (default `false`) — opts this resource into DCR (`/oauth/register`) and CIMD clients. Requires `resourceUri` and permits empty `redirectUris` (pure protected resources are saved as public PKCE-only resources without issuing a client secret).
- **`dynamicRedirectSchemes`** (default `[]`, up to 10 schemes) — optional per-resource allowlist of safe custom desktop IDE URI schemes (for example `["cursor", "vscode"]`). Dangerous and web schemes (`http`, `https`, `javascript`, `data`, `file`, `vbscript`, `blob`, `about`, `mailto`, `tel`, `ftp`, `ws`, `wss`) are always blocked.

Security boundaries for dynamic clients:

- **Discovery (RFC 8414):** Metadata for `<origin>/oauth` is published at `GET /.well-known/oauth-authorization-server/oauth`, `GET /oauth/.well-known/oauth-authorization-server`, and `GET /oauth/.well-known/openid-configuration` with `registration_endpoint: "<issuer>/register"` and `client_id_metadata_document_supported: true`. Discovery, `/oauth/jwks`, `/oauth/register`, and `/oauth/token` send `Access-Control-Allow-Origin: *` without `Access-Control-Allow-Credentials`. Built-in Quorum MCP discovery at `/.well-known/oauth-authorization-server` remains separate.
- **Hardened DCR (`POST /oauth/register`):** Enabled only when at least one enabled application has `allowDynamicClients: true` (otherwise returns HTTP `403`). Rate-limited (15 req/min; HTTP `429` returns `temporarily_unavailable`), 16 KiB body cap, bounded storage cap, `token_endpoint_auth_method: "none"` and PKCE `S256` only, honoring client-declared `grant_types`. Accepts only loopback HTTP callbacks (`127.0.0.1`, `localhost`, `[::1]`) or safe custom URI schemes; external `https://` and non-loopback `http://` callbacks are always rejected. Unused registrations expire after 24 hours (extended to 30 days once authorized) and grant no access until a user explicitly approves a specific opted-in `resource`.
- **SSRF-safe CIMD:** Cold outbound fetches occur only during `GET /oauth/auth` targeting a single enabled application with `allowDynamicClients: true` (or when refreshing an expired entry during consent for that resource), never on `/oauth/token` or `/oauth/token/revocation`. Requires a canonical non-root `https://` URL on port 443 with no query string, IP literal, single-label or internal hostname, credentials, or fragment. Core resolves DNS asynchronously via `dns.promises.Resolver` (`resolve4`/`resolve6`), blocks private/loopback/link-local/CGNAT/ULA/IPv4-compatible/IPv4-mapped/IPv4-translated/NAT64/6to4/Teredo/benchmark/ORCHID addresses, pins the validated IP on an isolated (`agent: false`) TLS socket, forbids HTTP redirects, enforces a 3-second timeout and 16 KiB JSON limit, applies singleflight deduplication, a global concurrency cap (4), and a bounded negative cache, requires exact `client_id` match and `token_endpoint_auth_method: "none"`, validates `redirect_uris` and `grant_types` with the same rules as DCR, and caches metadata for 60–900 seconds.
- **Explicit target binding & consent:** Dynamic clients must send a single `resource` parameter matching an enabled application with `allowDynamicClients: true` (custom IDE scheme redirects are accepted only when allowlisted on that resource). Consent always requires explicit confirmation (never auto-reused for dynamic clients, and dynamic approval never enables silent reuse or overwrites static consent on hybrid applications) and displays the client name (marked self-declared for DCR, or with the HTTPS metadata origin for CIMD) alongside the target resource URL. Every grant records both `app_id` and `client_id`, preventing cross-client grant reuse. Editing the application, revoking policy access, calling `/oauth/token/revocation`, or revoking the application in profile settings immediately invalidates active dynamic-client grants and refresh tokens.

#### Configuring an external MCP server

1. Publish RFC 9728 Protected Resource Metadata on the external MCP server (for example `GET https://mcp.example.com/.well-known/oauth-protected-resource`):

```json
{
  "resource": "https://mcp.example.com/mcp",
  "authorization_servers": ["https://quorum.example.com/oauth"],
  "scopes_supported": ["openid", "profile", "email"],
  "bearer_methods_supported": ["header"]
}
```

2. Validate incoming `Authorization: Bearer <token>` JWTs on every MCP request against `https://quorum.example.com/oauth/jwks`:
   - Signature algorithm: `RS256` only.
   - `iss === "https://quorum.example.com/oauth"`.
   - `aud === "https://mcp.example.com/mcp"` (or the application's configured `audience`).
   - Unexpired `exp`, and inspect `sub`, `email`, `name`, plus `groups` / `resource_access[aud].roles` when policy-managed mode is enabled.
   - On missing or invalid bearer tokens, return HTTP `401` with `WWW-Authenticate: Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource"`.

<a id="личные-подключения-google"></a>

## Personal Google connections

[Google Workspace](./google-workspace.md) uses a separate OAuth client for the assistant, encrypted personal tokens, and confirmation before external writes. It is separate from SSO login and from applications using Collaborative as their OAuth provider.
