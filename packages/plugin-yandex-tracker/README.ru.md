# `@asmblyr-collaborative/plugin-yandex-tracker`

[English](README.md) · [Русский](README.ru.md)

Доверенный плагин **Яндекс Трекера** (`namespace: tracker`) с зашифрованным хранением сервисного ключа, default-deny матрицей прав на очереди, read-only инструментами для MCP/AI-ассистента и созданием задач с учётом метаданных Collaborative.

## Возможности (capabilities)

Добавьте `@asmblyr-collaborative/plugin-yandex-tracker` в `asmblyr.plugins` и утвердите в `asmblyr.pluginPermissions`:

- `identity.profile` — отображаемое имя автора для подписи в описании и аудита
- `identity.policies` — привязка прав очередей (`readPolicyIds`, `createPolicyIds`) к политикам Collaborative
- `identity.email` — сопоставление email пользователя для режима `own_only`
- `items.read` — проверка прав на запись Collaborative при привязке через `sourceRecord`
- `collections.manage` и `storage.own` — собственный реестр созданных задач `plugin_tracker_issue_links`
- `settings` и `secrets.own` — хранение правил очередей и зашифрованного ключа доступа (`asmblyr_plugin_setting_secrets`, AES / Yandex KMS с автоматической ротацией)

## Модель безопасности (защита от Confused Deputy)

1. **Минимальные права сервисного аккаунта в Трекере:** выдавайте SA доступ только к нужным очередям (без прав администратора организации). `POST /tracker/admin/test-connection` предупреждает, если ключ видит лишние очереди вне allowlist.
2. **Default-deny allowlist очередей:** даже `superuser` ограничен явно включёнными очередями в `queueRules`.
3. **Три режима чтения (`readScope`):** `none` (только создание заявок), `own_only` (только задачи, где email пользователя совпадает с автором/исполнителем/наблюдателем), `queue` (открытые задачи всей очереди для указанных политик).
4. **Запрет сырого YQL:** `search-issues` принимает только структурированные поля и принудительно ограничивает запрос разрешёнными очередями на сервере.
5. **Post-fetch проверки:** `get-issue` проверяет очередь до и после ответа (защита от перенесённых задач `DEV-1 → EXEC-9`), фильтрует `excludeTags` и ограниченно-доступные задачи, а также вырезает `links` на неразрешённые очереди.
6. **MCP и AI-ассистент строго read-only:** `create-issue` не регистрируется как model/MCP tool и доступен только через HTTP и `context.plugins.invoke`.

## Маршруты

| Маршрут                               | MCP / Ассистент                              | Назначение                                                                                                                                         |
| ------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /tracker/list-queues`           | `plugin_tracker__list_queues` (`readOnly`)   | Доступные вызывающему очереди и его права                                                                                                          |
| `POST /tracker/search-issues`         | `plugin_tracker__search_issues` (`readOnly`) | Структурированный поиск задач в разрешённых очередях                                                                                               |
| `POST /tracker/get-issue`             | `plugin_tracker__get_issue` (`readOnly`)     | Детали задачи с post-fetch проверками и фильтрацией связей                                                                                         |
| `POST /tracker/create-issue`          | Нет                                          | Создание задачи (HTTP и `context.plugins.invoke`) с тегами, футером, `allowedCustomFields`, идемпотентностью `uniqueKey` и записью в `issue_links` |
| `GET /tracker/links`                  | Нет                                          | Поиск созданных через Collaborative задач по `collection`+`itemId`, `issueKey` или `sourcePlugin`                                                  |
| `POST /tracker/admin/test-connection` | Нет (superuser)                              | Проверка IAM/OAuth-подключения и отчёт об охвате SA                                                                                                |
| `GET /tracker/admin/remote-queues`    | Нет (superuser)                              | Загрузка списка очередей для UI настройки (`/extensions/tracker/settings`)                                                                         |
