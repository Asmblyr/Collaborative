<!-- languages -->

[English](README.md) · [Русский](README.ru.md)

<!-- /languages -->

<p align="center">
  <img src="docs/assets/brand/quorum-logo-dark.svg#gh-dark-mode-only" alt="Quorum by Asmblyr" width="380">
  <img src="docs/assets/brand/quorum-logo-light.svg#gh-light-mode-only" alt="Quorum by Asmblyr" width="380">
</p>

<p align="center">
  <strong>Self-hosted Airtable alternative on PostgreSQL — built by Asmblyr.</strong><br>
  Real-time collaboration with field-level locks, granular RBAC, built-in OIDC IdP, and an AI assistant with MCP.
</p>

<p align="center">
  <a href="https://github.com/Asmblyr/quorum/actions/workflows/verify.yml"><img src="https://github.com/Asmblyr/quorum/actions/workflows/verify.yml/badge.svg?branch=main" alt="Build and checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2447F9?labelColor=0D0E12" alt="MIT license"></a>
  <a href="https://github.com/Asmblyr/quorum/releases"><img src="https://img.shields.io/github/v/release/Asmblyr/quorum?color=0E9F6E&labelColor=0D0E12" alt="Latest release"></a>
  <a href="deploy/README.md"><img src="https://img.shields.io/badge/PostgreSQL-17%2B-5B7CFF?labelColor=0D0E12" alt="PostgreSQL 17+"></a>
</p>

<p align="center">
  <a href="#why-quorum">Why Quorum</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#how-quorum-compares">Comparison</a> ·
  <a href="docs/index.md">Documentation</a> ·
  <a href="https://github.com/Asmblyr/quorum/discussions">Discussions</a>
</p>

Quorum is an open-source workspace for teams managing structured data together on
their own PostgreSQL infrastructure. Model collections, relationships, tables,
and forms; collaborate on the same records live without overwriting teammates;
control access down to individual rows and fields; and connect AI assistants
through the exact same permission model.

The interface and documentation are natively maintained in **English** and **Russian**.

<p align="center">
  <img src="docs/assets/screenshots/requests-table-dark.en.png#gh-dark-mode-only" alt="A shared requests workspace in Quorum with statuses, related customers, live presence, filters, and saved views">
  <img src="docs/assets/screenshots/requests-table-light.en.png#gh-light-mode-only" alt="A shared requests workspace in Quorum with statuses, related customers, live presence, filters, and saved views">
</p>

<p align="center"><em>A shared request queue in Quorum (Cobalt theme, fictional demo data).</em></p>

## Why Quorum

- **Live presence & field-level locks** — See who has a record open and which exact
  field they are editing in real time. Saved changes stream into open tables and
  cards; if two edits collide, resolve the conflict while keeping your local draft.
- **Built-in AI assistant & external MCP under caller RBAC** — Connect any
  OpenAI-compatible model or an external MCP client (Claude, Cursor, Antigravity).
  Both the in-app assistant and MCP share the exact same data tools and enforce
  the signed-in user's permissions.
- **Granular collection, row & field RBAC** — Reusable policies decide who can
  read or edit each collection, row condition, or individual field consistently
  across the UI, HTTP API, TypeScript SDK, and AI tools.
- **Passkeys, SSO & built-in OIDC Identity Provider** — Sign in with passwords,
  passkeys, or external SSO, and use Quorum itself as an OIDC provider with PKCE,
  rotating refresh tokens, and group claims.
- **Structured tables, relations & forms** — Save personal or shared views, build
  conditional multi-section forms, attach files via S3, follow discussions next to
  records, and inspect full field-level change history.
- **Typed SDK, CLI & Plugin Kit** — Generate strict TypeScript types from your
  live schema (`asm generate`) and extend Quorum with custom pages, field editors,
  record panels, and H3 v2 server routes.

<p align="center">
  <img src="docs/assets/screenshots/request-record-dark.en.png#gh-dark-mode-only" alt="A Quorum record card opened beside the table showing a live field lock, editable form fields, History and Discussion tabs">
  <img src="docs/assets/screenshots/request-record-light.en.png#gh-light-mode-only" alt="A Quorum record card opened beside the table showing a live field lock, editable form fields, History and Discussion tabs">
</p>

<p align="center"><em>Side-by-side record card with real-time presence, field-level editing lock, change history, and discussions.</em></p>

## What you can build

| Scenario             | A workspace for                                                          |
| -------------------- | ------------------------------------------------------------------------ |
| Requests and intake  | Shared queues with statuses, linked customers, SLAs, attachments, notes. |
| Catalogs and content | Structured entries, descriptions, tags, files, and related collections.  |
| Internal operations  | Directories, resources, approvals, and policies with field-level access. |

These are examples of schemas you can model in Quorum rather than fixed templates.

## Quick start

> **0.x release:** Each installation is intended for one team. Review the
> [feature map and current limits](docs/guide/features.md) before adopting Quorum
> in production. Workspaces organize collections and do not provide tenant
> isolation; collections are modeled inside Quorum rather than auto-imported from
> arbitrary existing tables.

### Docker Compose

Prepare an external PostgreSQL 17+ database and S3-compatible bucket, copy
`deploy/env.example` to a private file outside the repository, and launch
matching Core and UI containers:

```sh
cp deploy/env.example /private/quorum.env
# Set DATABASE_URL, ASMBLYR_SETUP_TOKEN (32+ chars), AUTH_UI_URL, and SECRETS_LOCAL_KEY

export ASMBLYR_CORE_IMAGE=ghcr.io/asmblyr/quorum-core:edge
export ASMBLYR_UI_IMAGE=ghcr.io/asmblyr/quorum-ui:edge
export ASMBLYR_ENV_FILE=/private/quorum.env
docker compose -f deploy/compose.yaml up -d --wait
```

Open `http://localhost:3000/setup` to create the first administrator. For pinned
release digests and **Kubernetes / Helm** (`oci://ghcr.io/asmblyr/charts/quorum`),
see the [deployment guide](deploy/README.md).

### Run from source

Follow [local setup](docs/guide/getting-started.md) to run PostgreSQL, Core, and
the Next.js UI locally.

## How Quorum compares

| Capability                                | Quorum        | Airtable      | NocoDB    | Baserow   | Directus  |
| ----------------------------------------- | ------------- | ------------- | --------- | --------- | --------- |
| Self-hosted & MIT licensed                | **Yes (MIT)** | No (Cloud)    | AGPL / EE | MIT + EE  | BSL 1.1   |
| Real-time field locks & conflict recovery | **Built-in**  | Presence only | Limited   | Presence  | No        |
| AI Assistant + MCP with caller RBAC       | **Built-in**  | Paid add-on   | Partial   | Paid tier | Beta      |
| Field- & row-level permissions            | **Included**  | Enterprise    | Paid tier | Paid tier | Included  |
| Built-in OIDC Identity Provider           | **Included**  | No            | No        | No        | No        |
| Native English & Russian UI + docs        | **Included**  | EN only       | Community | Community | Community |

## Connect your tools and extend Quorum

Use the HTTP API and typed TypeScript SDK under the exact same access policies as
the UI, generate types with the CLI, or build extensions with Plugin Kit.

```sh
npm install @asmblyr/quorum-sdk
npm install --save-dev @asmblyr/quorum-cli
```

```ts
import { createClient } from "@asmblyr/quorum-sdk";

const client = createClient({ baseUrl: "/api" });

const { data } = await client.items.list("requests", {
  fields: ["id", "code", "title", "priority", "status"],
  sort: "updated_at",
  direction: "desc",
  limit: 20,
});
```

Explore the guides:

- **Product:** [Collections & records](docs/features/data.md) ·
  [Workspaces & views](docs/features/workspaces.md) ·
  [Access & RBAC](docs/features/access.md) ·
  [Live collaboration](docs/features/realtime.md) ·
  [AI Assistant](docs/features/assistant.md) ·
  [External MCP](docs/features/external-mcp.md)
- **Developers:** [HTTP API](docs/reference/http.md) ·
  [SDK](docs/reference/sdk-guide.md) ·
  [CLI](docs/reference/cli-guide.md) ·
  [Build a plugin](docs/development/first-extension.md) ·
  [Architecture](docs/development/architecture.md)

## Get involved

- Questions, ideas, and show-and-tell: [GitHub Discussions](https://github.com/Asmblyr/quorum/discussions)
- Bugs and feature requests: [GitHub Issues](https://github.com/Asmblyr/quorum/issues)
- Contributing code: [Contribution guide](CONTRIBUTING.md)
- Security vulnerabilities: [Security policy](SECURITY.md)

## License

Built by **Asmblyr**. Released under the [MIT License](LICENSE). Third-party
dependencies retain their own licenses. The optional local S3 service uses MinIO
under AGPL. The wordmark uses Geist under
[SIL OFL 1.1](apps/ui/src/app/fonts/OFL.txt).
