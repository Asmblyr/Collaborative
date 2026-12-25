# Матрица HTTP-маршрутов

Сгенерировано из Core и проверенного каталога доступа. 291 деклараций.

Это описание границ; их исполнение проверяют интеграционные тесты. Динамические маршруты плагинов и внутренние endpoints oidc-provider не перечисляются отдельно.

| Метод и путь | Доступ | Источник в репозитории |
| --- | --- | --- |
| `GET /.well-known/oauth-authorization-server` | Public MCP/OAuth discovery metadata; no credentials or user data. | `apps/core/src/mcp/routes.ts` |
| `GET /.well-known/oauth-authorization-server/oauth` | Public RFC 8414 OAuth authorization server metadata for /oauth; no credentials or user data. | `apps/core/src/oauth/routes.ts` |
| `OPTIONS /.well-known/oauth-authorization-server/oauth` | Public CORS preflight without credentials; no data access. | `apps/core/src/oauth/routes.ts` |
| `GET /.well-known/oauth-protected-resource/api/mcp` | Public MCP/OAuth discovery metadata; no credentials or user data. | `apps/core/src/mcp/routes.ts` |
| `POST /assistant/attachments` | Активный человек с доступом к ассистенту; загрузка личного черновика вложения (S3 до 10 МБ или inline текст/CSV до 200 КБ) | `apps/core/src/assistant/attachments/routes.ts` |
| `DELETE /assistant/attachments/:id` | Активный человек с доступом к ассистенту; удаление собственного неприкреплённого черновика вложения | `apps/core/src/assistant/attachments/routes.ts` |
| `GET /assistant/attachments/:id/preview` | Активный человек с доступом к ассистенту; предпросмотр собственного изображения, включая superuser | `apps/core/src/assistant/attachments/routes.ts` |
| `GET /assistant/conversations` | Активный человек с доступом к чату; только собственные сессии | `apps/core/src/assistant/history-routes.ts` |
| `POST /assistant/conversations` | Активный человек с доступом к чату; создаёт собственную сессию с пустым контекстом | `apps/core/src/assistant/history-routes.ts` |
| `DELETE /assistant/conversations/:id` | Активный человек с доступом к чату; только собственная неактивная сессия | `apps/core/src/assistant/history-routes.ts` |
| `GET /assistant/conversations/:id` | Активный человек с доступом к чату; только собственная история, включая superuser | `apps/core/src/assistant/history-routes.ts` |
| `PATCH /assistant/conversations/:id` | Активный человек с доступом к чату; переименовывает только собственную сессию | `apps/core/src/assistant/history-routes.ts` |
| `POST /assistant/filter/validate` | Человек: superuser ИЛИ хотя бы один grant read/create/update; инструменты проверяют права отдельно | `apps/core/src/assistant/routes.ts` |
| `POST /assistant/messages` | Человек: superuser ИЛИ хотя бы один grant read/create/update; инструменты проверяют права отдельно | `apps/core/src/assistant/routes.ts` |
| `POST /assistant/messages/:id/cancel` | Человек: superuser ИЛИ хотя бы один grant read/create/update; инструменты проверяют права отдельно | `apps/core/src/assistant/routes.ts` |
| `POST /assistant/selection/validate` | Человек: superuser ИЛИ хотя бы один grant read/create/update; инструменты проверяют права отдельно | `apps/core/src/assistant/routes.ts` |
| `PATCH /assistant/sessions/:id` | Активный человек с доступом к чату; переименовывает только собственную сессию | `apps/core/src/assistant/history-routes.ts` |
| `GET /assistant/skills` | Активный человек с доступом к ассистенту; только навыки, доступные пользователю по правам коллекций и политикам | `apps/core/src/skills/routes.ts` |
| `GET /assistant/status` | Человек: superuser ИЛИ хотя бы один grant read/create/update; инструменты проверяют права отдельно | `apps/core/src/assistant/routes.ts` |
| `POST /assistant/write-proposals/:id/confirm` | Активный человек с доступом к ассистенту; однократное подтверждение собственного предложения записи с перепроверкой текущих прав | `apps/core/src/assistant/routes.ts` |
| `POST /assistant/write-proposals/:id/reject` | Активный человек с доступом к ассистенту; отклонение собственного ожидающего предложения записи | `apps/core/src/assistant/routes.ts` |
| `POST /auth/browser/google/start` | Активный пользователь, точный Origin AUTH_UI_URL; proof в HttpOnly cookie. | `apps/core/src/auth/browser/google.ts` |
| `POST /auth/browser/invitations/claim` | Точный Origin AUTH_UI_URL; credential rate limits для входа. HttpOnly session cookie; выход идемпотентен, отзывает только текущую сессию. | `apps/core/src/auth/browser/routes.ts` |
| `POST /auth/browser/login` | Точный Origin AUTH_UI_URL; credential rate limits для входа. HttpOnly session cookie; выход идемпотентен, отзывает только текущую сессию. | `apps/core/src/auth/browser/routes.ts` |
| `POST /auth/browser/logout` | Точный Origin AUTH_UI_URL; credential rate limits для входа. HttpOnly session cookie; выход идемпотентен, отзывает только текущую сессию. | `apps/core/src/auth/browser/routes.ts` |
| `POST /auth/browser/passkeys/login` | Точный Origin AUTH_UI_URL; credential rate limits для входа. HttpOnly session cookie; выход идемпотентен, отзывает только текущую сессию. | `apps/core/src/auth/browser/routes.ts` |
| `POST /auth/browser/passkeys/options` | Точный Origin AUTH_UI_URL; credential rate limits для входа. HttpOnly session cookie; выход идемпотентен, отзывает только текущую сессию. | `apps/core/src/auth/browser/routes.ts` |
| `POST /auth/browser/sso/:provider/start` | Точный Origin AUTH_UI_URL; настроенный провайдер; для link необходима активная сессия. | `apps/core/src/auth/browser/sso.ts` |
| `POST /auth/cli/authorize` | Активная человеческая сессия подтверждает одноразовый код PKCE S256 на 60 секунд для точного loopback callback. | `apps/core/src/auth/cli/routes.ts` |
| `GET /auth/cli/config` | Публичное обнаружение CLI; только настроенный URL согласия, без credentials. | `apps/core/src/auth/cli/routes.ts` |
| `POST /auth/cli/token` | Одноразовый код, PKCE verifier и точный callback. Только schema:read на 10 минут; действует лимит запросов. | `apps/core/src/auth/cli/routes.ts` |
| `POST /auth/federation-token` | Подписанный GitLab CI assertion и активная федерация | `apps/core/src/services/federation-routes.ts` |
| `POST /auth/invitations/accept` | Одноразовый invitation token и новый пароль | `apps/core/src/auth/routes.ts` |
| `POST /auth/invitations/claim` | Одноразовый invitation/recovery token; создаёт человеческую сессию. Recovery отзывает прежние сеансы и способы входа | `apps/core/src/auth/routes.ts` |
| `POST /auth/login` | Проверка email и пароля; ограничение частоты | `apps/core/src/auth/routes.ts` |
| `POST /auth/logout` | Refresh token в теле либо Bearer сессии | `apps/core/src/auth/routes.ts` |
| `GET /auth/me` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/routes.ts` |
| `POST /auth/passkeys/login` | Одноразовый challenge, подпись сохранённого passkey, точный origin/RP ID и user verification; активный пользователь | `apps/core/src/auth/passkeys/routes.ts` |
| `POST /auth/passkeys/options` | Публичный WebAuthn challenge, пять минут; общий credential rate limit | `apps/core/src/auth/passkeys/routes.ts` |
| `GET /auth/providers` | Публичные ID и подписи провайдеров | `apps/core/src/auth/sso/routes.ts` |
| `POST /auth/refresh` | Действительный refresh token; ротация и защита от повторного использования | `apps/core/src/auth/routes.ts` |
| `POST /auth/service-token` | Действительный сервисный ключ | `apps/core/src/services/routes.ts` |
| `POST /auth/setup` | Setup secret и отсутствие созданных пользователей; ограничение частоты | `apps/core/src/auth/routes.ts` |
| `GET /auth/setup/status` | Публичный статус первой настройки | `apps/core/src/auth/routes.ts` |
| `POST /auth/sso/:provider/callback` | Проверка SSO flow, state/PKCE и ответа провайдера | `apps/core/src/auth/sso/routes.ts` |
| `POST /auth/sso/:provider/start` | Начало SSO; привязка требует действующей пользовательской сессии | `apps/core/src/auth/sso/routes.ts` |
| `GET /collections` | Активный principal; только доступные коллекции и поля | `apps/core/src/collections/routes.ts` |
| `POST /collections` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `DELETE /collections/:name` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/lifecycle-routes.ts` |
| `PUT /collections/:name/display` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `POST /collections/:name/fields` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `DELETE /collections/:name/fields/:field` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/lifecycle-routes.ts` |
| `PATCH /collections/:name/fields/:field` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `POST /collections/:name/fields/:field/configuration` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PUT /collections/:name/fields/:field/configuration` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `GET /collections/:name/fields/:field/impact` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/lifecycle-routes.ts` |
| `PUT /collections/:name/fields/:field/presentation` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PUT /collections/:name/fields/:field/search` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PATCH /collections/:name/folder` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PUT /collections/:name/form` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `GET /collections/:name/impact` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/lifecycle-routes.ts` |
| `DELETE /collections/:name/materialized-view` | Человек-superuser; отключает MV из каталога с проверкой зависимостей, удаляет метаданные/права; сохраняет PostgreSQL объект и данные | `apps/core/src/collections/materialized-routes.ts` |
| `PATCH /collections/:name/navigation` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `POST /collections/:name/relations` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PUT /collections/:name/relations/:field/search` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PATCH /collections/:name/settings` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `GET /collections/:name/terms` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/terms/routes.ts` |
| `PUT /collections/:name/terms` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/terms/routes.ts` |
| `DELETE /collections/:name/terms/:id` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/terms/routes.ts` |
| `PUT /collections/:name/terms/:id` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/terms/routes.ts` |
| `DELETE /connections/google` | Активная человеческая сессия; удаляет собственные токены, flows и предложения, пытается отозвать Google grant | `apps/core/src/connections/routes.ts` |
| `GET /connections/google` | Активная человеческая сессия; состояние только собственного подключения, без токенов | `apps/core/src/connections/routes.ts` |
| `GET /connections/google/callback` | Редирект результата; подключение требует активную сессию, одноразовые state и browser proof, совпадение владельца. | `apps/core/src/auth/browser/google.ts` |
| `POST /connections/google/callback` | Активная человеческая сессия; собственный flow, browser proof, state/nonce/PKCE и та же конфигурация клиента | `apps/core/src/connections/routes.ts` |
| `POST /connections/google/start` | Активная человеческая сессия; одноразовый OAuth flow владельца с browser proof и PKCE | `apps/core/src/connections/routes.ts` |
| `DELETE /connections/google/writes/:id` | Активная человеческая сессия; отмена собственного ожидающего предложения | `apps/core/src/connections/routes.ts` |
| `GET /connections/google/writes/:id` | Активная человеческая сессия; собственное неистекшее предложение и то же активное подключение | `apps/core/src/connections/routes.ts` |
| `POST /connections/google/writes/:id/confirm` | Активная человеческая сессия; однократное подтверждение собственного предложения, перепроверка подключения и исходных данных; не MCP-инструмент | `apps/core/src/connections/routes.ts` |
| `GET /extensions` | Активный principal; метаданные включённых UI-плагинов | `apps/core/src/plugins/ui-routes.ts` |
| `GET /extensions/:namespace/drafts/:id` | Активный principal; подготовленный черновик только своего principal и namespace, с TTL | `apps/core/src/plugins/action-draft-routes.ts` |
| `GET /files` | Человек + files/read либо update; superuser bypass. Общая библиотека команды | `apps/core/src/files/routes.ts` |
| `POST /files` | Человек + files/update; superuser bypass. Загрузка до 25 MiB, валидация метаданных, защита используемых ссылок | `apps/core/src/files/routes.ts` |
| `DELETE /files/:id` | Человек + files/update; superuser bypass. Загрузка до 25 MiB, валидация метаданных, защита используемых ссылок | `apps/core/src/files/routes.ts` |
| `GET /files/:id` | Активный principal: superuser, человек с files/read/update либо доступная ссылка в разрешённом поле записи; чужие файлы скрыты | `apps/core/src/files/routes.ts` |
| `PATCH /files/:id` | Человек + files/update; superuser bypass. Изменение title/description и visibility private/public одного ready-файла; публикация и отзыв ссылки записываются в историю. | `apps/core/src/files/routes.ts` |
| `GET /files/:id/content` | Активный principal: superuser, человек с files/read/update либо доступная ссылка в разрешённом поле записи; чужие файлы скрыты | `apps/core/src/files/routes.ts` |
| `GET /files/:id/events` | Человек + files/read либо update; superuser bypass. Общая библиотека команды | `apps/core/src/files/routes.ts` |
| `GET /files/resolve` | Активный principal: superuser, человек с files/read/update либо доступная ссылка в разрешённом поле записи; чужие файлы скрыты | `apps/core/src/files/routes.ts` |
| `GET /filter-presets/:collection` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/items/filter-preset-routes.ts` |
| `POST /filter-presets/:collection` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/items/filter-preset-routes.ts` |
| `DELETE /filter-presets/:collection/:id` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/items/filter-preset-routes.ts` |
| `PUT /filter-presets/:collection/:id` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/items/filter-preset-routes.ts` |
| `POST /folders` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `DELETE /folders/:id` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PATCH /folders/:id` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `PATCH /folders/:id/order` | Человек: superuser; системная и plugin-owned структура дополнительно защищена | `apps/core/src/collections/routes.ts` |
| `GET /health` | Публичная проверка процесса | `apps/core/src/app.ts` |
| `POST /invitations` | Человек: superuser ИЛИ users/update; приглашение одного или нескольких пользователей с необязательной политикой из разрешённого набора | `apps/core/src/auth/user-routes.ts` |
| `POST /invitations/bulk` | Человек: superuser ИЛИ users/update; массовое приглашение пользователей с необязательной политикой из разрешённого набора | `apps/core/src/auth/user-routes.ts` |
| `GET /item-events/:collection` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `GET /items/:collection` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `PATCH /items/:collection` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `POST /items/:collection` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `DELETE /items/:collection/:id` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `GET /items/:collection/:id` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `PATCH /items/:collection/:id` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `GET /items/:collection/:id/related` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `GET /items/:collection/:id/relations/:field` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-routes.ts` |
| `PATCH /items/:collection/:id/relations/:field` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-routes.ts` |
| `POST /items/:collection/:id/relations/:field` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-routes.ts` |
| `GET /items/:collection/:id/relations/:field/candidates` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-routes.ts` |
| `GET /items/:collection/:id/relations/:field/links/:linkId` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-link-routes.ts` |
| `PATCH /items/:collection/:id/relations/:field/links/:linkId` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-link-routes.ts` |
| `POST /items/:collection/:id/relations/:field/links/to/:targetId` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-link-routes.ts` |
| `POST /items/:collection/:id/relations/:field/records` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/relation-link-routes.ts` |
| `POST /items/:collection/commit` | Активный principal; личные read/create/update и поля всех затронутых записей. expectedValues требует чтения обновляемых полей; конфликт откатывает весь commit | `apps/core/src/items/relation-routes.ts` |
| `GET /materialized-views` | Человек-superuser; обнаружение существующих materialized views в public без регистрации/REFRESH; Core/plugin объекты исключены | `apps/core/src/collections/materialized-routes.ts` |
| `POST /materialized-views` | Человек-superuser; атомарное подключение заполненного public MV с поддерживаемыми полями и устойчивым уникальным ключом. Только метаданные отображения/расположения, без SQL/DDL/REFRESH; права другим пользователям не выдаются | `apps/core/src/collections/materialized-routes.ts` |
| `DELETE /mcp` | MCP-purpose bearer only; active human/session, current account action/field/row permissions and published extension gates. General read/write mode; no collection selection. MCP publication still applies. No cookies, service or ordinary API tokens. | `apps/core/src/mcp/routes.ts` |
| `GET /mcp` | MCP-purpose bearer only; active human/session, current account action/field/row permissions and published extension gates. General read/write mode; no collection selection. MCP publication still applies. No cookies, service or ordinary API tokens. | `apps/core/src/mcp/routes.ts` |
| `OPTIONS /mcp` | Public CORS preflight without credentials; no data access. | `apps/core/src/mcp/routes.ts` |
| `POST /mcp` | MCP-purpose bearer only; active human/session, current account action/field/row permissions and published extension gates. General read/write mode; no collection selection. MCP publication still applies. No cookies, service or ordinary API tokens. | `apps/core/src/mcp/routes.ts` |
| `GET /mcp/authorizations/:request` | Active human session; inspect or approve/deny a pending MCP request. Consent chooses general read/write only. Live account and extension permissions apply automatically, without collection selection. Write cannot exceed requested/current rights. | `apps/core/src/mcp/routes.ts` |
| `POST /mcp/authorizations/:request` | Active human session; inspect or approve/deny a pending MCP request. Consent chooses general read/write only. Live account and extension permissions apply automatically, without collection selection. Write cannot exceed requested/current rights. | `apps/core/src/mcp/routes.ts` |
| `OPTIONS /mcp/oauth/:operation` | Public CORS preflight without credentials; no data access. | `apps/core/src/mcp/routes.ts` |
| `GET /mcp/oauth/authorize` | Public OAuth authorization entry; registered callback, S256 challenge and exact MCP resource. Redirects to human login and explicit consent. | `apps/core/src/mcp/routes.ts` |
| `POST /mcp/oauth/register` | Public rate-limited OAuth client registration; exact HTTPS or HTTP loopback callbacks, no grant. | `apps/core/src/mcp/routes.ts` |
| `POST /mcp/oauth/revoke` | Owning client ID and access/refresh credential revoke that connection; unknown credentials also succeed. | `apps/core/src/mcp/routes.ts` |
| `POST /mcp/oauth/token` | One-use code with PKCE or rotating refresh token; exact client/resource and active approving human/session. Purpose-bound MCP credentials only. | `apps/core/src/mcp/routes.ts` |
| `GET /monitoring/browser` | Активная человеческая сессия; только публичный браузерный DSN и разрешённые флаги, без серверного DSN. Сервисные токены не допускаются | `apps/core/src/monitoring/routes.ts` |
| `GET /navigation` | Активный principal; настройки навигации и отображения расширений | `apps/core/src/settings/navigation-routes.ts` |
| `GET /notifications` | Активная человеческая сессия; собственные уведомления Core и включённых плагинов с фильтрами, доступ и отображаемые имена записей проверяются заново батчем | `apps/core/src/notifications/routes.ts` |
| `POST /notifications/:id/actions/:actionId` | Активная человеческая сессия; собственное уведомление, текущий доступ к записи и исполнение привязанного H3-маршрута плагина под сессией вызывающего | `apps/core/src/notifications/routes.ts` |
| `POST /notifications/:id/read` | Активная человеческая сессия; собственное уведомление и текущий доступ к записи | `apps/core/src/notifications/routes.ts` |
| `GET /notifications/preferences` | Активная человеческая сессия; личные настройки каналов и категорий уведомлений | `apps/core/src/notifications/channels/routes.ts` |
| `PUT /notifications/preferences` | Активная человеческая сессия; обновление личных настроек каналов, приватности и категорий | `apps/core/src/notifications/channels/routes.ts` |
| `GET /notifications/push/config` | Активная человеческая сессия; публичный VAPID-ключ для подписки браузера | `apps/core/src/notifications/channels/routes.ts` |
| `GET /notifications/push/subscriptions` | Активная человеческая сессия; список собственных подключённых браузерных устройств без ключей шифрования | `apps/core/src/notifications/channels/routes.ts` |
| `POST /notifications/push/subscriptions` | Активная человеческая сессия; регистрация HTTPS Web Push подписки с SSRF-проверкой (до 15 устройств) | `apps/core/src/notifications/channels/routes.ts` |
| `DELETE /notifications/push/subscriptions/:id` | Активная человеческая сессия; удаление собственной Web Push подписки | `apps/core/src/notifications/channels/routes.ts` |
| `POST /notifications/push/test` | Активная человеческая сессия; отправка тестового Web Push на собственные устройства | `apps/core/src/notifications/channels/routes.ts` |
| `POST /notifications/read-all` | Активная человеческая сессия; собственные уведомления активных источников до границы снимка списка по часам PostgreSQL | `apps/core/src/notifications/routes.ts` |
| `GET /oauth-apps` | Человек: oauth/read ИЛИ update; superuser bypass | `apps/core/src/oauth/routes.ts` |
| `POST /oauth-apps` | Человек: oauth/update; superuser bypass | `apps/core/src/oauth/routes.ts` |
| `PUT /oauth-apps/:id` | Человек: oauth/update; superuser bypass | `apps/core/src/oauth/routes.ts` |
| `POST /oauth-apps/:id/secret` | Человек: oauth/update; superuser bypass | `apps/core/src/oauth/routes.ts` |
| `GET /oauth-apps/status` | Человек: oauth/read ИЛИ update; superuser bypass | `apps/core/src/oauth/routes.ts` |
| `GET /oauth-interactions/:uid` | Человек; UID, собственная сессия, правила приложения и согласие | `apps/core/src/oauth/interactions.ts` |
| `POST /oauth-interactions/:uid` | Человек; UID, собственная сессия, правила приложения и согласие | `apps/core/src/oauth/interactions.ts` |
| `GET /oauth/.well-known/oauth-authorization-server` | Public RFC 8414 OAuth authorization server metadata for /oauth; no credentials or user data. | `apps/core/src/oauth/routes.ts` |
| `OPTIONS /oauth/.well-known/oauth-authorization-server` | Public CORS preflight without credentials; no data access. | `apps/core/src/oauth/routes.ts` |
| `ALL /oauth/*` | Протокольные endpoints oidc-provider: discovery/JWKS публичны, остальные используют проверки OAuth/OIDC | `apps/core/src/oauth/routes.ts` |
| `POST /oauth/complete/:uid` | Текущий пользователь, подписанные cookies взаимодействия OAuth и совпадающий Origin; идентификатор пользователя должен совпадать с сессией | `apps/core/src/oauth/interactions.ts` |
| `OPTIONS /oauth/register` | Public CORS preflight without credentials; no data access. | `apps/core/src/oauth/routes.ts` |
| `POST /oauth/register` | Public rate-limited RFC 7591 dynamic client registration for public PKCE clients (loopback HTTP or allowlisted custom URI schemes only); grants no access without an opted-in protected resource and explicit user consent. | `apps/core/src/oauth/routes.ts` |
| `GET /permissions` | Человек: policies/read ИЛИ update; superuser bypass | `apps/core/src/permissions/routes.ts` |
| `POST /permissions` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/permissions/routes.ts` |
| `DELETE /permissions/:id` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/permissions/routes.ts` |
| `GET /permissions/:id` | Человек: policies/read ИЛИ update; superuser bypass | `apps/core/src/permissions/routes.ts` |
| `PATCH /permissions/:id` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/permissions/routes.ts` |
| `GET /permissions/me` | Активный principal; только собственные права | `apps/core/src/permissions/routes.ts` |
| `GET /policies` | Человек: policies/read ИЛИ update; superuser bypass | `apps/core/src/policies/routes.ts` |
| `POST /policies` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/policies/routes.ts` |
| `DELETE /policies/:id` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/policies/routes.ts` |
| `GET /policies/:id` | Человек: policies/read ИЛИ update; superuser bypass | `apps/core/src/policies/routes.ts` |
| `PATCH /policies/:id` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/policies/routes.ts` |
| `DELETE /policies/:id/permissions/:permissionId` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/policies/routes.ts` |
| `PUT /policies/:id/permissions/:permissionId` | Только человек-superuser: изменение состава политик и permissions | `apps/core/src/policies/routes.ts` |
| `PUT /policies/:id/users` | Человек: superuser ИЛИ policies/update + политика в разрешённом наборе; атомарная замена назначений без изменения себя и superuser | `apps/core/src/policies/routes.ts` |
| `DELETE /policies/:id/users/:userId` | Человек: superuser ИЛИ policies/update + политика в разрешённом наборе; менеджер не меняет себя и superuser | `apps/core/src/policies/routes.ts` |
| `PUT /policies/:id/users/:userId` | Человек: superuser ИЛИ policies/update + политика в разрешённом наборе; менеджер не меняет себя и superuser | `apps/core/src/policies/routes.ts` |
| `GET /policies/applications` | Человек: policies/read ИЛИ update; каталог приложений с управлением через политики, без секретов | `apps/core/src/policies/routes.ts` |
| `POST /presence` | Активная человеческая сессия; каждый heartbeat проверяет read коллекции/строки или доступ раздела. /files требует files/read либо update у человека, или superuser. Возвращает только ID, имя, аватар и число окон; без email/сессий/значений записи | `apps/core/src/presence/routes.ts` |
| `DELETE /presence/:clientId` | Активная человеческая сессия; удаляет только собственное окно этой сессии, без требования сохраняющегося read | `apps/core/src/presence/routes.ts` |
| `GET /public/files/:id/content` | Без авторизации: только явно опубликованный ready-файл (visibility=public). Приватный/удалённый файл — 404; no-store/CSP/nosniff. Без списка и метаданных. | `apps/core/src/files/public-routes.ts` |
| `GET /ready` | Публичная проверка готовности, без секретов | `apps/core/src/health/readiness.ts` |
| `DELETE /realtime/locks` | Активная человеческая сессия; освобождает только собственную lease с совпадающим clientId, даже после потери read/update | `apps/core/src/realtime/routes.ts` |
| `POST /realtime/locks` | Активная человеческая сессия; read и update указанного поля и строки. Атомарная 30-секундная lease, конфликт 409 FIELD_LOCKED | `apps/core/src/realtime/routes.ts` |
| `GET /realtime/stream` | Активная человеческая сессия через Bearer token или браузерную HttpOnly cookie; scope проверяется теми же collection/row read правилами, что GET /items. Поток повторно проверяет доступ и закрывается при его потере. Presence только для этой сессии | `apps/core/src/realtime/stream.ts` |
| `GET /schema` | Активный пользователь или сервисный аккаунт: доступные коллекции, wire-типы и разрешения на поля. Без записей, defaults и условий политик; private/no-store; accepts scoped CLI schema:read access and includes permission-gated generated plugin model contracts | `apps/core/src/schema/routes.ts` |
| `GET /search` | Активный principal; действие и поля коллекции, связанные данные и история проверяются отдельно | `apps/core/src/items/routes.ts` |
| `GET /service-accounts` | Человек: services/read ИЛИ update; superuser bypass | `apps/core/src/services/routes.ts` |
| `POST /service-accounts` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/routes.ts` |
| `GET /service-accounts/:id` | Человек: services/read ИЛИ update; superuser bypass | `apps/core/src/services/routes.ts` |
| `PUT /service-accounts/:id` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/routes.ts` |
| `POST /service-accounts/:id/federations` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/federation-routes.ts` |
| `DELETE /service-accounts/:id/federations/:federationId` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/federation-routes.ts` |
| `POST /service-accounts/:id/keys` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/routes.ts` |
| `DELETE /service-accounts/:id/keys/:keyId` | Человек: superuser ИЛИ services/update; все текущие и запрошенные политики сервиса в разрешённом наборе, включая ключи и федерации | `apps/core/src/services/routes.ts` |
| `GET /settings/access` | Активный человек; разделы, режим изменения и разрешённый набор назначаемых политик из актуальной БД | `apps/core/src/settings/access-routes.ts` |
| `GET /settings/assistant` | Человек: assistant/read ИЛИ update; superuser bypass | `apps/core/src/settings/routes.ts` |
| `PUT /settings/assistant` | Человек: assistant/update; superuser bypass | `apps/core/src/settings/routes.ts` |
| `GET /settings/assistant/telemetry` | Человек: assistant/read ИЛИ update; superuser bypass | `apps/core/src/settings/routes.ts` |
| `GET /settings/extension-registry` | Человек: plugins/read либо update; superuser bypass; только настроенные пакеты | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id` | Человек: plugins/read либо update; superuser bypass | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id/dependencies` | Человек: plugins/read либо update; superuser bypass | `apps/core/src/plugins/registry-routes.ts` |
| `POST /settings/extension-registry/:id/disable` | Человек: plugins/update; superuser bypass; сохраняет желаемое состояние до перезапуска | `apps/core/src/plugins/registry-routes.ts` |
| `POST /settings/extension-registry/:id/enable` | Человек: plugins/update; superuser bypass; сохраняет желаемое состояние до перезапуска | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id/health` | Человек: plugins/read либо update; snapshot текущего процесса | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id/history` | Человек: plugins/read либо update; superuser bypass | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id/permissions` | Человек: plugins/read либо update; superuser bypass | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/extension-registry/:id/versions` | Человек: plugins/read либо update; только установленная версия | `apps/core/src/plugins/registry-routes.ts` |
| `GET /settings/integrations` | Только активная человеческая сессия superuser; безопасные параметры и наличие ключей, без значений секретов | `apps/core/src/integrations/routes.ts` |
| `PUT /settings/integrations/:section` | Только superuser; полный запрет изменения env-группы, revision, атомарное перешифрование при смене защиты | `apps/core/src/integrations/routes.ts` |
| `POST /settings/integrations/:section/test` | Только superuser; credential rate limit, проверка соединения без сохранения настроек | `apps/core/src/integrations/routes.ts` |
| `GET /settings/monitoring` | Только human superuser; локальные метрики текущего экземпляра Core, без DSN и пользовательских данных | `apps/core/src/monitoring/routes.ts` |
| `GET /settings/navigation` | Человек: plugins/read ИЛИ update; superuser bypass | `apps/core/src/settings/navigation-routes.ts` |
| `PUT /settings/navigation` | Человек: plugins/update; superuser bypass | `apps/core/src/settings/navigation-routes.ts` |
| `GET /settings/options/collections` | Человек: policies; только проекция схемы без записей; read ИЛИ update соответствующего раздела | `apps/core/src/settings/access-routes.ts` |
| `GET /settings/options/policies` | Человек: users ИЛИ policies ИЛИ services; только ID/названия; read ИЛИ update соответствующего раздела | `apps/core/src/settings/access-routes.ts` |
| `GET /settings/options/users` | Человек: oauth; только ID/email; read ИЛИ update соответствующего раздела | `apps/core/src/settings/access-routes.ts` |
| `GET /settings/plugins` | Человек: plugins/read ИЛИ update; superuser bypass | `apps/core/src/plugins/settings-routes.ts` |
| `GET /settings/plugins/:namespace` | Человек: plugins/read ИЛИ update; superuser bypass | `apps/core/src/plugins/settings-routes.ts` |
| `PUT /settings/plugins/:namespace` | Человек: plugins/update; superuser bypass | `apps/core/src/plugins/settings-routes.ts` |
| `POST /settings/policies/preview-condition` | Человек: policies/read ИЛИ update; superuser bypass; предпросмотр числа подходящих строк для условия политики без раскрытия данных записей | `apps/core/src/policies/routes.ts` |
| `GET /settings/skills` | Человек: skills/read ИЛИ update; superuser bypass | `apps/core/src/skills/routes.ts` |
| `POST /settings/skills` | Человек: skills/update; superuser bypass | `apps/core/src/skills/routes.ts` |
| `DELETE /settings/skills/:id` | Человек: skills/update; superuser bypass | `apps/core/src/skills/routes.ts` |
| `PUT /settings/skills/:id` | Человек: skills/update; superuser bypass | `apps/core/src/skills/routes.ts` |
| `GET /settings/terms` | Человек: terms/read ИЛИ update; superuser bypass | `apps/core/src/terms/routes.ts` |
| `POST /settings/terms` | Человек: terms/update; superuser bypass | `apps/core/src/terms/routes.ts` |
| `PUT /settings/terms/:id` | Человек: terms/update; superuser bypass | `apps/core/src/terms/routes.ts` |
| `POST /sign/sso/:provider` | Точный Origin AUTH_UI_URL; настроенный провайдер; для link необходима активная сессия. | `apps/core/src/auth/browser/sso.ts` |
| `GET /sign/sso/:provider/callback` | Одноразовые state/PKCE и browser proof; для link проверяется сессия владельца. | `apps/core/src/auth/browser/sso.ts` |
| `GET /system-collections` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `DELETE /system-collections/:name/fields/:field` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `POST /system-collections/:name/fields/:field/configuration` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `PUT /system-collections/:name/fields/:field/configuration` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `GET /system-collections/:name/records` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `GET /system-collections/:name/records/:id` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `PATCH /system-collections/:name/records/:id` | Активная человеческая сессия суперпользователя. Только разрешённые системные сущности и зарегистрированные пользовательские поля; встроенные колонки защищены | `apps/core/src/system-collections/routes.ts` |
| `GET /system-collections/users/form` | Human superuser only; safe user form fields, layout and owner grants, without authentication columns. | `apps/core/src/auth/user-form-routes.ts` |
| `PUT /system-collections/users/form` | Human superuser only; safe layout and explicit native/custom owner-field grants. Native fields default to read only, custom fields to hidden. Does not grant user administration or related-row access. | `apps/core/src/auth/user-form-routes.ts` |
| `GET /table-views/:collection` | Human account and collection read access. Personal/collection views plus the explicit workspaceId (UUID or all); omission uses personal saved workspace. Collection membership and field permissions are enforced. Reading does not change the personal selection. | `apps/core/src/preferences/table-view-routes.ts` |
| `POST /table-views/:collection` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/preferences/table-view-routes.ts` |
| `DELETE /table-views/:collection/:id` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/preferences/table-view-routes.ts` |
| `PUT /table-views/:collection/:id` | Человек и доступ к коллекции; личный владелец, общие виды изменяет superuser | `apps/core/src/preferences/table-view-routes.ts` |
| `GET /table-views/:collection/default` | Human account and collection read access. Personal/collection views plus the explicit workspaceId (UUID or all); omission uses personal saved workspace. Collection membership and field permissions are enforced. Reading does not change the personal selection. | `apps/core/src/preferences/table-view-routes.ts` |
| `GET /translations` | Активный пользователь или сервисный аккаунт; схема ограничена доступными вызывающему коллекциями и полями, статические каталоги активных плагинов, без записей и defaults | `apps/core/src/translations/routes.ts` |
| `GET /users` | Человек: users/read или update ИЛИ policies/read или update; superuser bypass | `apps/core/src/auth/user-routes.ts` |
| `POST /users` | Человек: users/update; superuser bypass | `apps/core/src/auth/user-routes.ts` |
| `GET /users/:id/access` | Человек: users/read ИЛИ update; superuser bypass | `apps/core/src/auth/user-routes.ts` |
| `PUT /users/:id/delegation` | Только человек-superuser: явный набор готовых политик, которые пользователь вправе назначать | `apps/core/src/auth/user-routes.ts` |
| `GET /users/:id/extension` | Активный пользователь с users/read и обычными read-правами коллекции | `apps/core/src/auth/profile-extension-routes.ts` |
| `PATCH /users/:id/extension` | Активный пользователь с users/update и обычными read/create/update-правами коллекции | `apps/core/src/auth/profile-extension-routes.ts` |
| `GET /users/:id/form` | Active human session with users/read; safe profile and existing virtual grants. Raw custom columns require a superuser. | `apps/core/src/auth/user-form-routes.ts` |
| `PATCH /users/:id/form` | Active human session with users/update; safe native profile writes. Custom-column writes require a superuser. Credentials and privileges are protected. | `apps/core/src/auth/user-form-routes.ts` |
| `POST /users/:id/invitation` | Человек: superuser ИЛИ users/update; повторное приглашение только в пределах разрешённого набора, без доступа к аккаунтам с собственным делегированием | `apps/core/src/auth/user-routes.ts` |
| `PUT /users/:id/policies` | Человек: superuser ИЛИ policies/update с чтением users; атомарная замена политик пользователя в разрешённом наборе без изменения себя и superuser | `apps/core/src/auth/user-routes.ts` |
| `GET /users/:id/profile` | Активный пользователь с users/read; публичные сведения профиля без credentials | `apps/core/src/auth/profile-extension-routes.ts` |
| `PATCH /users/:id/profile` | Активный пользователь с users/update; только поля профиля, без изменения статуса и привилегий | `apps/core/src/auth/profile-extension-routes.ts` |
| `GET /users/:id/profile-display` | Активный человек с users/read или superuser; настроенная проекция профиля целевого пользователя | `apps/core/src/auth/profile-display-routes.ts` |
| `POST /users/:id/recovery` | Свежий человек-superuser; только другой активный обычный пользователь. Одноразовая ссылка на 30 минут, аудит; не делегируется | `apps/core/src/auth/user-routes.ts` |
| `PATCH /users/:id/status` | Человек: superuser ИЛИ users/update; активация или отключение другого пользователя без изменения себя и superuser, с отзывом сессий при отключении | `apps/core/src/auth/user-routes.ts` |
| `GET /users/me` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/profile-routes.ts` |
| `PATCH /users/me` | Active human session; own non-avatar profile fields need explicit field write grants or users/update. Own avatar remains freely editable. Credentials, email and privileges remain protected. | `apps/core/src/auth/profile-routes.ts` |
| `POST /users/me/avatar` | Собственная человеческая сессия; приватное растровое изображение до 2 MiB, настроенное файловое хранилище и credential rate limit | `apps/core/src/auth/profile-avatar-routes.ts` |
| `GET /users/me/extension` | Собственная человеческая сессия и обычные read-права коллекции; скрытые поля и строки не раскрываются | `apps/core/src/auth/profile-extension-routes.ts` |
| `PATCH /users/me/extension` | Собственная человеческая сессия; read и create/update, обычные правила строк, полей, связей и файлов | `apps/core/src/auth/profile-extension-routes.ts` |
| `GET /users/me/form` | Active human session; own safe profile, explicitly granted custom fields and legacy virtual values. Hidden values and conditions are omitted. | `apps/core/src/auth/user-form-routes.ts` |
| `PATCH /users/me/form` | Active human session; own field writes follow explicit grants, native fields also allow users/update. Own avatar is freely editable. Security, appearance and personal applications use independent endpoints. | `apps/core/src/auth/user-form-routes.ts` |
| `GET /users/me/identities` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/sso/routes.ts` |
| `DELETE /users/me/identities/:id` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/sso/routes.ts` |
| `GET /users/me/mcp-connections` | Active human session; own MCP endpoint and active connections, without tokens or another user's clients. | `apps/core/src/mcp/routes.ts` |
| `DELETE /users/me/mcp-connections/:id` | Active human session; revoke only own MCP connection and all its access/refresh credentials immediately. | `apps/core/src/mcp/routes.ts` |
| `GET /users/me/oauth-apps` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/oauth/consent-routes.ts` |
| `DELETE /users/me/oauth-apps/:id` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/oauth/consent-routes.ts` |
| `GET /users/me/passkeys` | Собственная активная человеческая сессия; только публичные сведения о ключах | `apps/core/src/auth/passkeys/routes.ts` |
| `POST /users/me/passkeys` | Собственный session-bound challenge, свежий вход и WebAuthn verification; до десяти ключей | `apps/core/src/auth/passkeys/routes.ts` |
| `DELETE /users/me/passkeys/:id` | Собственный ключ, свежий человеческий вход; нельзя удалить последний способ входа | `apps/core/src/auth/passkeys/routes.ts` |
| `POST /users/me/passkeys/options` | Собственная активная человеческая сессия не старше пяти минут | `apps/core/src/auth/passkeys/routes.ts` |
| `POST /users/me/password` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/profile-routes.ts` |
| `POST /users/me/password/setup` | Собственная свежая человеческая сессия; только если пароля ещё нет | `apps/core/src/auth/profile-routes.ts` |
| `GET /users/me/preferences` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/preferences/routes.ts` |
| `PATCH /users/me/preferences` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/preferences/routes.ts` |
| `GET /users/me/profile-display` | Активный человек; только собственные значения заранее настроенных selfVisible путей, без права произвольного чтения коллекций | `apps/core/src/auth/profile-display-routes.ts` |
| `GET /users/me/sessions` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/profile-routes.ts` |
| `DELETE /users/me/sessions/:id` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/auth/profile-routes.ts` |
| `GET /users/me/table-preferences/:collection` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/preferences/routes.ts` |
| `PATCH /users/me/table-preferences/:collection` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/preferences/routes.ts` |
| `PUT /users/me/workspace` | Человек, только собственный профиль/ресурс; workspace дополнительно проверяет видимость | `apps/core/src/workspaces/routes.ts` |
| `GET /users/profile-display` | Только human superuser; конфигурация блока профиля | `apps/core/src/auth/profile-display-routes.ts` |
| `PUT /users/profile-display` | Только human superuser; явно разрешает ограниченную проекцию выбранных полей управляющим пользователями и при selfVisible владельцу профиля | `apps/core/src/auth/profile-display-routes.ts` |
| `GET /users/profile-display/sources` | Только human superuser; разрешённые пользовательские поля и пути M2O, без данных записей | `apps/core/src/auth/profile-display-routes.ts` |
| `GET /users/profile-extension` | Активный пользователь с users/read; имя выбранной коллекции и ключа | `apps/core/src/auth/profile-extension-routes.ts` |
| `PUT /users/profile-extension` | Только human superuser; связывает обычную UUID-коллекцию, не выдаёт права и не удаляет данные | `apps/core/src/auth/profile-extension-routes.ts` |
| `GET /users/references` | Активная человеческая сессия; только ID и подпись пользователя, ограниченные поиск и пагинация; сервисные ключи запрещены | `apps/core/src/auth/user-routes.ts` |
| `GET /workspaces` | Человек; только пространства с доступными коллекциями (superuser видит все) | `apps/core/src/workspaces/routes.ts` |
| `POST /workspaces` | Человек: superuser | `apps/core/src/workspaces/routes.ts` |
| `DELETE /workspaces/:id` | Человек: superuser | `apps/core/src/workspaces/routes.ts` |
| `PUT /workspaces/:id` | Человек: superuser | `apps/core/src/workspaces/routes.ts` |
