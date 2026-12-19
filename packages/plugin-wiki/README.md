# `@asmblyr-collaborative/plugin-wiki`

[English](README.md) · [Русский](README.ru.md)

Optional Wiki plugin (`namespace: wiki`) with spaces, nested page trees, a direct-on-page Tiptap v3 block editor (`/` slash commands), revision history with restore, optimistic conflict detection, and live Collection Table & KPI blocks executed under caller permissions.

## Capabilities

Add `@asmblyr-collaborative/plugin-wiki` to `asmblyr.plugins` and approve these capabilities in `asmblyr.pluginPermissions`:

- `identity.profile` — author and editor display names
- `identity.policies` — policy-based space RBAC (`readPolicyIds`, `editPolicyIds`, `superuser`)
- `items.read` — live `asmblyr-table` and `asmblyr-kpi` blocks executed strictly under caller permissions
- `collections.manage` & `storage.own` — owns `plugin_wiki_spaces`, `plugin_wiki_pages`, and `plugin_wiki_revisions`
- `settings` — validates `maxContentChars`, `maxRevisionsPerPage`, and `maxBlockRows`

## Access Model

- Creating, updating, archiving, and deleting spaces require a superuser. Deleting a non-empty space is blocked (`409 WIKI_SPACE_NOT_EMPTY`).
- Space visibility is either `authenticated` (all signed-in users) or `restricted` (only callers holding a policy in `readPolicyIds` or `editPolicyIds`, plus superusers).
- Unpublished pages (`draft`, `archived`) are visible only to space editors, superusers, or the page author. Unauthorized reads return `404`.
- Live data blocks (`POST /wiki/blocks/query`) reject `asmblyr_*` and `plugin_*` collections and query ordinary collections solely through `context.items.list(...)` with the caller's row/field permissions.

## Editor & Canonical Format

Pages are stored in Markdown (`content_md`) with lossless conversion to/from the Tiptap block editor:

- Headings (`#`, `##`, `###`), inline marks (bold, italic, strike, code, safe links), lists, blockquotes, code blocks, horizontal rules
- Callouts: `> [!INFO]`, `> [!OK]`, `> [!WARN]`, `> [!CRIT]`
- Live Collection Table: fenced ` ```asmblyr-table ` block with inline config panel inside the page
- Live KPI Metric: fenced ` ```asmblyr-kpi ` block with inline config panel inside the page
- Mermaid diagram: fenced ` ```mermaid ` block

## Routes

| Route                             | Description                                                    |
| --------------------------------- | -------------------------------------------------------------- |
| `GET /wiki/spaces`                | List readable spaces and `canCreateSpace` flag                 |
| `POST /wiki/spaces`               | Create a space (superuser)                                     |
| `PATCH /wiki/spaces/:id`          | Update/archive a space (superuser)                             |
| `DELETE /wiki/spaces/:id`         | Delete an empty space (superuser)                              |
| `GET /wiki/tree?spaceId=...`      | List readable page tree nodes without full body                |
| `POST /wiki/pages`                | Create a page or subpage and initial revision v1               |
| `GET /wiki/pages/:id`             | Read a page with breadcrumbs and `canEdit`                     |
| `PATCH /wiki/pages/:id`           | Update page (`expectedVersion` -> `409 WIKI_PAGE_CONFLICT`)    |
| `DELETE /wiki/pages/:id`          | Delete a page (reparents children up one level)                |
| `GET /wiki/pages/:id/revisions`   | List revision history sorted newest first                      |
| `POST /wiki/pages/:id/restore`    | Restore a revision as a new incremented version                |
| `GET /wiki/search?q=...&spaceId=` | Search readable pages by title, slug, and extracted plain text |
| `POST /wiki/blocks/query`         | Execute a live `table` or `kpi` block under caller permissions |

UI entry: `/extensions/wiki/home`.
