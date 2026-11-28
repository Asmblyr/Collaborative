<a id="обсуждения-и-уведомления"></a>

# Discussions and notifications

Notifications open from the header bell and on the dedicated **Notifications
Center** page (`/notifications`). The assistant remains a separate widget;
disabling AI does not disable discussions or notifications.

<a id="подписка-на-запись"></a>

## Event sources and addressing

- **Record subscriptions.** Use **Follow** in a record's Discussion tab. Posting
  your first comment automatically follows that discussion; explicitly
  unfollowing prevents later comments of your own from re-enabling it.
- **Mentions (`@mentions`).** Plugins with the `notifications` capability may
  pass up to 20 `mentionUserIds` with `audience` (`subscribers`, `mentions`, or
  `subscribers_and_mentions`). Core removes the actor, inactive accounts, and
  users without record read access. A user who is both subscribed and mentioned
  receives a single notification with category `mention`.
- **Plugin hooks (`HookContext.notifications`).** Transactional `items.create`
  and `items.update` hooks for plugins with approved `notifications` capability
  may call `publish`, `update`, and `remove` in the same PostgreSQL transaction.
- **Core assignment events (`source = "core"`).** For M2O fields targeting
  `@users`, set the opt-in field presentation flag `notifyOnAssign: true`. When
  a new user is assigned, Core publishes an `assignment` notification with an
  Adaptive Card and record navigation link without exposing private field values.

Your own actions never notify you. Editing a comment updates both the excerpt
and Adaptive Card of its notification; deleting a comment removes its
notifications.

<a id="каналы-доставки-и-браузерные-push-уведомления"></a>

## Delivery channels and browser push

Under **Settings → Notifications** (`/settings?tab=notifications`), each user
configures personal delivery channels:

- **Web Push (Service Worker + VAPID + outbox).** Browser subscriptions register
  through `/notification-sw.js` and deliver system notifications even when tabs
  are closed (RFC 8291 `aes128gcm` encryption, RFC 8292 ES256 VAPID signing).
  VAPID keys can be provided via `PUSH_VAPID_PUBLIC_KEY` /
  `PUSH_VAPID_PRIVATE_KEY` (and optional `PUSH_VAPID_SUBJECT`) or are
  automatically generated and persisted in `asmblyr_settings`. Up to 15 devices
  per user; endpoints require HTTPS and pass SSRF validation (blocking
  private/loopback/link-local/metadata IPs).
- **Transactional outbox and ACL recheck.** Delivery jobs are enqueued in
  `asmblyr_notification_deliveries` inside the same transaction as the
  notification, and the multi-replica worker (`FOR UPDATE SKIP LOCKED`)
  re-verifies user status and record row permissions right before sending.
  `404`/`410` responses automatically remove expired subscriptions; `429`/`5xx`
  failures retry with exponential backoff.
- **Background-tab fallback.** When Web Push is not active on the current
  device, an open background tab can display browser `Notification` API alerts
  driven by SSE (automatically suppressed when Service Worker Web Push is active
  to prevent duplicate banners).
- **Privacy and category filters.** `hidePreview` hides excerpts and actor names
  in system push banners, and each category (`mention`, `assignment`, `action`,
  `comment`, `workflow`, `system`) can be toggled independently. Email,
  Telegram, and Webhook adapters are not yet implemented (the outbox is ready
  for them).

<a id="входящие"></a>

## Inbox behavior, Realtime, and Adaptive Cards

The bell shows the actor, category badge, title, excerpt, collection,
human-readable record label (`itemLabel`), timestamp, and an **All / Unread**
toggle. Clicking an unread item marks it read and navigates; already-read items
navigate immediately. Navigation respects the unsaved-changes guard.

- **Realtime over SSE.** Inbox changes and read state synchronize across tabs
  immediately through the shared `/realtime/stream` SSE connection
  (`notifications.changed` via `PostgresRealtimeBus`), replacing 30-second
  polling. Reconnect and window focus trigger a safety refresh.
- **Adaptive Cards v1.5.** Notifications may include a validated `card` payload
  (safe subset: `TextBlock` with safe inline markdown and no HTML/URLs,
  `FactSet`, `ColumnSet`/`Column`, `Container`, `Badge`, `Image` using a Core
  `fileId` or allowlisted icon, `Input.Text`, `Input.ChoiceSet`, `Input.Toggle`,
  `Action.Execute`, `Action.Navigate`; max 16 KB, depth ≤ 6, ≤ 40 elements,
  ≤ 5 actions). External URLs, raw HTML, and `Action.OpenUrl` are rejected.
- **Interactive actions (`Action.Execute`).** Card buttons execute through
  `POST /notifications/:id/actions/:actionId`. Server-side `action_bindings` are
  never exposed to clients; Core re-checks record access, validates `inputs`,
  and invokes the plugin's ordinary H3 route handler under the caller's session
  with no privilege escalation. The comments plugin uses this to support quick
  replies directly from the Notifications Center.
- **Retention and permissions.** Core retains the latest 200 notifications per
  user and re-checks read permissions (including row rules) and `itemLabel` in
  batches per collection. **Mark all as read** supports `source`/`category`
  filters and validates `before` against PostgreSQL `NOW()` to eliminate clock
  skew. Disabling a plugin hides its events while preserving data. Deleting a
  record removes subscriptions and notifications; collections are tracked by
  stable ID.

<a id="api-и-sdk"></a>

## API and SDK

- `GET /notifications?limit=50&unreadOnly=false&category=&source=` returns
  `{ data, unread, total, readBefore }`.
- `POST /notifications/:id/read` returns 204; another user's or unavailable
  notification returns 404.
- `POST /notifications/read-all` with `{ before: readBefore, source?, category? }`
  returns 204.
- `POST /notifications/:id/actions/:actionId` with `{ inputs? }` returns
  `{ status: "ok", message?, notification }`.

An active human account is required. Service accounts may comment with the usual
grants but have no personal inbox or subscriptions. The SDK exposes `list`,
`read`, `readAll`, and `executeAction`.

<a id="контракт-плагина"></a>

## Plugin contract

The `notifications` capability requires administrator approval. Normal HTTP
handlers receive `following`, `follow`, `publish`, `update`, and `remove` via
`useAsmblyr(event)`; transactional hooks receive `publish`, `update`, and
`remove` via `HookContext.notifications`. Model handlers do not receive
privileged notification operations.

Core binds `source` to the package namespace, derives the actor from the caller,
validates `mentionUserIds` against record read permissions, and restricts
`actionBindings` paths strictly to `/<namespace>/`. Publish inside `withRecord`
or a transactional hook; external delivery is not performed.

`RecordPanelProps` supports optional `active` and `targetId`. Links use
`?panel=plugin:namespace:panel-id&target=entity-id` when `panelId` is present,
or navigate directly to the record when `panelId` is null.
