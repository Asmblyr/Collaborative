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
- When **Audience** is configured, also in the signed JWT **access token**:

```json
{
  "aud": "lavinmq",
  "scope": "openid profile email",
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

<a id="личные-подключения-google"></a>

## Personal Google connections

[Google Workspace](./google-workspace.md) uses a separate OAuth client for the assistant, encrypted personal tokens, and confirmation before external writes. It is separate from SSO login and from applications using Collaborative as their OAuth provider.
