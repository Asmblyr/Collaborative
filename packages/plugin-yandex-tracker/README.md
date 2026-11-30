# `@asmblyr-collaborative/plugin-yandex-tracker`

[English](README.md) · [Русский](README.ru.md)

Trusted workspace plugin for **Yandex Tracker** (`namespace: tracker`) with encrypted service-account credentials, default-deny queue RBAC, read-only MCP/AI assistant tools, and programmatic issue creation with Collaborative metadata tracking.

## Capabilities

Add `@asmblyr-collaborative/plugin-yandex-tracker` to `asmblyr.plugins` and approve these capabilities in `asmblyr.pluginPermissions`:

- `identity.profile` — author display name for Collaborative footer and audit links
- `identity.policies` — policy-based queue RBAC (`readPolicyIds`, `createPolicyIds`, `superuser`)
- `identity.email` — user email matching for `own_only` queue scope
- `items.read` — verifies caller access when linking an issue to a Collaborative record (`sourceRecord`)
- `collections.manage` & `storage.own` — owns `plugin_tracker_issue_links` metadata/idempotency registry
- `settings` & `secrets.own` — stores queue allowlist and encrypted credentials (`asmblyr_plugin_setting_secrets`, AES / Yandex KMS with automatic key rotation)

## Security Model (Confused Deputy Protection)

1. **Least Privilege in Yandex Tracker**: grant the service account access only to required queues (never organization admin). `POST /tracker/admin/test-connection` warns if the key sees queues outside the Collaborative allowlist.
2. **Default-deny allowlist**: even `superuser` is restricted to explicitly enabled queues in `queueRules`.
3. **Three `readScope` modes**: `none` (create-only), `own_only` (only issues where caller email matches author/assignee/follower), and `queue` (shared queue for approved policies).
4. **No raw YQL**: `search-issues` accepts only structured filters and enforces queue/user predicates on the server.
5. **Post-fetch checks**: `get-issue` checks the queue before and after fetching (blocking moved-issue leaks such as `DEV-1 -> EXEC-9`), enforces `excludeTags` and per-issue ACLs, and strips links pointing outside allowed queues.
6. **MCP & AI assistant are strictly read-only**: only `list-queues`, `search-issues`, and `get-issue` are exposed as model tools. `create-issue` is a plain HTTP / `context.plugins.invoke` endpoint.

## Routes

| Route                                 | MCP / Assistant                              | Description                                                                                                                                        |
| ------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /tracker/list-queues`           | `plugin_tracker__list_queues` (`readOnly`)   | Allowed queues and caller permissions                                                                                                              |
| `POST /tracker/search-issues`         | `plugin_tracker__search_issues` (`readOnly`) | Structured issue search within allowed queues                                                                                                      |
| `POST /tracker/get-issue`             | `plugin_tracker__get_issue` (`readOnly`)     | Single issue details with post-fetch guards and filtered links                                                                                     |
| `POST /tracker/create-issue`          | No                                           | Create issue (HTTP & `context.plugins.invoke`) with tags, actor footer, `allowedCustomFields`, `uniqueKey` idempotency, and `issue_links` metadata |
| `GET /tracker/links`                  | No                                           | Query issues created via Collaborative by `collection` + `itemId`, `issueKey`, or `sourcePlugin`                                                   |
| `POST /tracker/admin/test-connection` | No (superuser)                               | Verify IAM/OAuth connection and report SA queue scope                                                                                              |
| `GET /tracker/admin/remote-queues`    | No (superuser)                               | Load remote queues for the admin configuration UI (`/extensions/tracker/settings`)                                                                 |
