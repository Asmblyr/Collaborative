---
layout: home
title: Quorum — Self-hosted Airtable alternative on PostgreSQL
titleTemplate: false
description: Open-source collaborative workspace on PostgreSQL with live field locks, granular RBAC, built-in OIDC IdP, AI assistant with MCP, and TypeScript SDK by Asmblyr.

hero:
  name: Quorum
  text: Self-hosted Airtable on PostgreSQL
  tagline: Real-time collaboration with field-level locks, granular RBAC, built-in OIDC IdP, and an AI assistant with MCP — built by Asmblyr.
  image:
    light: /assets/brand/quorum-symbol.svg
    dark: /assets/brand/quorum-symbol-dark.svg
    alt: Quorum Active Grid emblem
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: Deploy with Docker & Helm
      link: /guide/deployment
    - theme: alt
      text: GitHub
      link: https://github.com/Asmblyr/quorum

features:
  - title: Live presence & field locks
    details: See who is viewing a record, prevent silent overwrites with soft field locks, and resolve edit conflicts cleanly across replicas.
    link: /features/realtime
    linkText: Live collaboration
  - title: Granular RBAC to field & row
    details: Model collections, relations, forms, and saved views with policy conditions enforced consistently across UI, HTTP API, AI, and MCP.
    link: /features/access
    linkText: Permissions & policies
  - title: Built-in OIDC Identity Provider
    details: Sign in with passkeys, Google, or Yandex SSO, and connect external applications and MCP clients directly to Quorum as an OAuth/OIDC provider.
    link: /features/identity
    linkText: Identity & SSO
  - title: AI Assistant & External MCP
    details: Streamed responses with context tools, explicit write proposals, quotas, and external MCP clients bounded by the caller's exact permissions.
    link: /features/assistant
    linkText: Assistant & MCP
  - title: Typed SDK, CLI & Plugins
    details: Generate strict TypeScript types from your live schema with @asmblyr/quorum-cli and extend Quorum with custom pages, field editors, and server routes.
    link: /reference/sdk-guide
    linkText: SDK & Plugin Kit
  - title: PostgreSQL + S3, zero lock-in
    details: Split stateless Core and UI containers backed by external PostgreSQL 17+ and S3-compatible storage, ready for Docker Compose or Kubernetes Helm.
    link: /guide/deployment
    linkText: Deployment guide
---

<ProductShowcase lang="en" />

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Quick start</span>
    <h2>Deploy on your own PostgreSQL in minutes</h2>
    <p>Run matching Core and UI containers via Docker Compose or Helm, then connect your apps with the published <code>@asmblyr/quorum-*</code> packages.</p>
  </div>
</div>

::: code-group

```sh [Docker Compose]
cp deploy/env.example /private/quorum.env
# Set DATABASE_URL, ASMBLYR_SETUP_TOKEN (32+ chars), AUTH_UI_URL, and SECRETS_LOCAL_KEY

export ASMBLYR_CORE_IMAGE=ghcr.io/asmblyr/quorum-core:0.2.2
export ASMBLYR_UI_IMAGE=ghcr.io/asmblyr/quorum-ui:0.2.2
export ASMBLYR_ENV_FILE=/private/quorum.env
docker compose -f deploy/compose.yaml up -d --wait
```

```sh [Kubernetes (Helm)]
helm upgrade --install quorum oci://ghcr.io/asmblyr/charts/quorum \
  --version 0.2.2 \
  --namespace quorum --create-namespace \
  --values /private/quorum-values.yaml \
  --wait --timeout 10m
```

```sh [TypeScript SDK & CLI]
npm install @asmblyr/quorum-sdk
npm install -g @asmblyr/quorum-cli

# Sign in and generate typed collection schemas from your live instance
asm login https://quorum.example.com
asm generate --out ./src/quorum.generated.ts
```

:::

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Comparison</span>
    <h2>How Quorum compares</h2>
    <p>Full MIT open source with no enterprise paywalls on permissions, live locks, OIDC, or MCP.</p>
  </div>
</div>

| Capability                                | Quorum        | Airtable      | NocoDB    | Baserow   | Directus  |
| ----------------------------------------- | ------------- | ------------- | --------- | --------- | --------- |
| Self-hosted & MIT licensed                | **Yes (MIT)** | No (Cloud)    | AGPL / EE | MIT + EE  | BSL 1.1   |
| Real-time field locks & conflict recovery | **Built-in**  | Presence only | Limited   | Presence  | No        |
| AI Assistant + MCP with caller RBAC       | **Built-in**  | Paid add-on   | Partial   | Paid tier | Beta      |
| Field- & row-level permissions            | **Included**  | Enterprise    | Paid tier | Paid tier | Included  |
| Built-in OIDC Identity Provider           | **Included**  | No            | No        | No        | No        |
| Native English & Russian UI + docs        | **Included**  | EN only       | Community | Community | Community |

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Documentation</span>
    <h2>Explore the full reference</h2>
    <p>Every guide describes the live contract and its boundaries. Open the interactive OpenAPI reference or jump straight into architecture and plugins.</p>
  </div>

  <div class="q-docs-grid">
    <div class="q-docs-card">
      <h3>Product</h3>
      <ul>
        <li><a href="/guide/features">Features &amp; limits</a></li>
        <li><a href="/features/data">Collections &amp; records</a></li>
        <li><a href="/features/workspaces">Workspaces &amp; views</a></li>
        <li><a href="/features/realtime">Live collaboration</a></li>
        <li><a href="/features/files">Files &amp; S3 storage</a></li>
        <li><a href="/features/notifications">Discussions &amp; notifications</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>API, SDK &amp; CLI</h3>
      <ul>
        <li><a href="/reference/http">HTTP API &amp; OpenAPI</a></li>
        <li><a href="/api/index.html" target="_blank" rel="noopener">Interactive Swagger UI</a></li>
        <li><a href="/reference/sdk-guide">TypeScript SDK guide</a></li>
        <li><a href="/reference/cli-guide">CLI &amp; type generation</a></li>
        <li><a href="/reference/packages">Published npm packages</a></li>
        <li><a href="/features/external-mcp">External MCP clients</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>Architecture &amp; Plugins</h3>
      <ul>
        <li><a href="/development/architecture">System architecture</a></li>
        <li><a href="/architecture/realtime">Quorum Live architecture</a></li>
        <li><a href="/development/first-extension">Build your first plugin</a></li>
        <li><a href="/reference/kit-guide">Plugin Kit guide</a></li>
        <li><a href="/development/assistant-architecture">Assistant &amp; context model</a></li>
        <li><a href="/assets/brand/README">Brand assets</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>Security &amp; Operations</h3>
      <ul>
        <li><a href="/guide/deployment">Docker &amp; Kubernetes deploy</a></li>
        <li><a href="/development/operations">Backups &amp; recovery</a></li>
        <li><a href="/security/overview">Security boundaries</a></li>
        <li><a href="/security/access-matrix">Access matrix</a></li>
        <li><a href="/features/connections">Connections &amp; encrypted secrets</a></li>
        <li><a href="/features/monitoring">Monitoring &amp; Sentry</a></li>
      </ul>
    </div>
  </div>
</div>
