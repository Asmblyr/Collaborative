<!-- languages -->

[English](README.md) · [Русский](README.ru.md)

<!-- /languages -->

<p align="center">
  <img src="docs/assets/brand/quorum-logo-dark.svg#gh-dark-mode-only" alt="Quorum от Asmblyr" width="380">
  <img src="docs/assets/brand/quorum-logo-light.svg#gh-light-mode-only" alt="Quorum от Asmblyr" width="380">
</p>

<p align="center">
  <strong>Открытая self-hosted альтернатива Airtable на PostgreSQL — проект Asmblyr.</strong><br>
  Совместная работа с блокировкой полей, права доступа до поля, встроенный OIDC IdP и ИИ-ассистент с MCP.
</p>

<p align="center">
  <a href="https://github.com/Asmblyr/quorum/actions/workflows/verify.yml"><img src="https://github.com/Asmblyr/quorum/actions/workflows/verify.yml/badge.svg?branch=main" alt="Сборка и проверки"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2447F9?labelColor=0D0E12" alt="Лицензия MIT"></a>
  <a href="https://github.com/Asmblyr/quorum/releases"><img src="https://img.shields.io/github/v/release/Asmblyr/quorum?color=0E9F6E&labelColor=0D0E12" alt="Последний релиз"></a>
  <a href="deploy/README.ru.md"><img src="https://img.shields.io/badge/PostgreSQL-17%2B-5B7CFF?labelColor=0D0E12" alt="PostgreSQL 17+"></a>
</p>

<p align="center">
  <a href="#почему-quorum">Почему Quorum</a> ·
  <a href="#быстрый-старт">Быстрый старт</a> ·
  <a href="#сравнение">Сравнение</a> ·
  <a href="docs/ru/index.md">Документация</a> ·
  <a href="https://github.com/Asmblyr/quorum/discussions">Discussions</a>
</p>

Quorum — открытое рабочее пространство для команд, которые вместе ведут
структурированные данные на собственной инфраструктуре PostgreSQL. Настраивайте
коллекции, связи, таблицы и формы, редактируйте записи одновременно без
затирания правок, управляйте доступом до уровня строк и полей и подключайте
ИИ-ассистента с теми же правами доступа.

Интерфейс и документация нативно поддерживаются на **русском** и **английском** языках.

<p align="center">
  <img src="docs/assets/screenshots/requests-table-dark.ru.png#gh-dark-mode-only" alt="Общая таблица заявок в Quorum: статусы, связанные клиенты, живое присутствие, фильтры и сохранённые виды">
  <img src="docs/assets/screenshots/requests-table-light.ru.png#gh-light-mode-only" alt="Общая таблица заявок в Quorum: статусы, связанные клиенты, живое присутствие, фильтры и сохранённые виды">
</p>

<p align="center"><em>Общая очередь заявок в Quorum (тема Cobalt, вымышленные демо-данные).</em></p>

## Почему Quorum

- **Живое присутствие и блокировка полей** — Сразу видно, кто открыл запись и
  какое именно поле редактирует. Сохранённые изменения мгновенно обновляют
  открытые таблицы и карточки, а при пересечении правок конфликт разбирается без
  потери вашего черновика.
- **Встроенный ИИ-ассистент и внешний MCP по правам пользователя** — Подключайте
  любую OpenAI-совместимую модель или внешний MCP-клиент (Claude, Cursor,
  Antigravity). Ассистент и MCP используют общие инструменты и строго соблюдают
  RBAC вошедшего пользователя.
- **Права до коллекции, строки и отдельного поля** — Переиспользуемые политики
  одинаково работают в интерфейсе, HTTP API, TypeScript SDK и инструментах ИИ.
- **Passkeys, SSO и встроенный OIDC Identity Provider** — Вход по паролю,
  passkey или внешнему SSO, плюс сам Quorum может выступать OIDC-провайдером с
  PKCE, ротацией refresh-токенов и группами.
- **Таблицы, связи и умные формы** — Личные и командные виды, условная видимость
  полей в секциях и вкладках, вложения в S3, обсуждения рядом с записью и полная
  история изменений.
- **Типизированный SDK, CLI и Plugin Kit** — Генерация TypeScript-типов по живой
  схеме (`asm generate`) и расширение продукта своими страницами, редакторами
  полей, карточными панелями и серверными маршрутами H3 v2.

<p align="center">
  <img src="docs/assets/screenshots/request-record-dark.ru.png#gh-dark-mode-only" alt="Карточка записи в Quorum рядом с таблицей: живая блокировка поля, форма редактирования, история изменений и обсуждение">
  <img src="docs/assets/screenshots/request-record-light.ru.png#gh-light-mode-only" alt="Карточка записи в Quorum рядом с таблицей: живая блокировка поля, форма редактирования, история изменений и обсуждение">
</p>

<p align="center"><em>Карточка записи рядом с таблицей: присутствие коллег, блокировка редактируемого поля, история и обсуждение.</em></p>

## Что можно собрать

| Сценарий            | Для чего использовать пространство                                     |
| ------------------- | ---------------------------------------------------------------------- |
| Заявки и обращения  | Общие очереди со статусами, клиентами, SLA, вложениями и обсуждениями. |
| Каталоги и контент  | Структурированные записи, описания, теги, файлы и связанные коллекции. |
| Внутренние процессы | Справочники, ресурсы, согласования и политики с доступом до поля.      |

Это примеры настройки под вашу команду, а не жёстко зашитые шаблоны.

## Быстрый старт

> **Релиз 0.x:** Одна установка рассчитана на одну команду. Перед внедрением
> изучите [возможности и текущие ограничения](docs/ru/guide/features.md).
> Рабочие пространства группируют коллекции и не изолируют арендаторов;
> коллекции моделируются в Quorum и не импортируются автоматически из
> произвольных таблиц PostgreSQL.

### Docker Compose

Подготовьте внешний PostgreSQL 17+ и S3-совместимый бакет, скопируйте
`deploy/env.example` в приватный файл вне репозитория и запустите пару
контейнеров Core и UI:

```sh
cp deploy/env.example /private/quorum.env
# Укажите DATABASE_URL, ASMBLYR_SETUP_TOKEN (от 32 символов), AUTH_UI_URL и SECRETS_LOCAL_KEY

export ASMBLYR_CORE_IMAGE=ghcr.io/asmblyr/quorum-core:edge
export ASMBLYR_UI_IMAGE=ghcr.io/asmblyr/quorum-ui:edge
export ASMBLYR_ENV_FILE=/private/quorum.env
docker compose -f deploy/compose.yaml up -d --wait
```

Откройте `http://localhost:3000/setup`, чтобы создать первого администратора.
Для закрепления релизных digest-ов и запуска в **Kubernetes / Helm**
(`oci://ghcr.io/asmblyr/charts/quorum`) смотрите
[руководство по развёртыванию](deploy/README.ru.md).

### Запуск из исходников

Следуйте [руководству первого запуска](docs/ru/guide/getting-started.md), чтобы
поднять PostgreSQL, Core и Next.js UI локально.

## Сравнение

| Возможность                          | Quorum         | Airtable      | NocoDB        | Baserow       | Directus   |
| ------------------------------------ | -------------- | ------------- | ------------- | ------------- | ---------- |
| Self-hosted и лицензия MIT           | **Да (MIT)**   | Нет (Облако)  | AGPL / EE     | MIT + EE      | BSL 1.1    |
| Блокировки полей и разбор конфликтов | **Из коробки** | Только онлайн | Ограничено    | Только онлайн | Нет        |
| ИИ-ассистент + MCP с правами RBAC    | **Из коробки** | Платно        | Частично      | Платный тариф | Бета       |
| Права на уровне строк и полей        | **Включено**   | Enterprise    | Платный тариф | Платный тариф | Включено   |
| Встроенный OIDC Identity Provider    | **Включено**   | Нет           | Нет           | Нет           | Нет        |
| Нативные RU + EN интерфейс и доки    | **Включено**   | Только EN     | Сообщество    | Сообщество    | Сообщество |

## Интеграция и расширение

HTTP API и типизированный TypeScript SDK работают по тем же политикам доступа,
что и интерфейс. CLI генерирует типы по схеме вашей установки, а Plugin Kit
позволяет собирать собственные расширения.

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

Полезные разделы документации:

- **Продукт:** [Коллекции и записи](docs/ru/features/data.md) ·
  [Пространства и виды](docs/ru/features/workspaces.md) ·
  [Права и RBAC](docs/ru/features/access.md) ·
  [Совместная работа](docs/ru/features/realtime.md) ·
  [ИИ-ассистент](docs/ru/features/assistant.md) ·
  [Внешний MCP](docs/ru/features/external-mcp.md)
- **Разработчикам:** [HTTP API](docs/ru/reference/http.md) ·
  [SDK](docs/ru/reference/sdk-guide.md) ·
  [CLI](docs/ru/reference/cli-guide.md) ·
  [Создать плагин](docs/ru/development/first-extension.md) ·
  [Архитектура](docs/ru/development/architecture.md)

## Участвуйте в развитии

- Вопросы, идеи и обсуждения: [GitHub Discussions](https://github.com/Asmblyr/quorum/discussions)
- Ошибки и предложения: [GitHub Issues](https://github.com/Asmblyr/quorum/issues)
- Изменения кода: [Руководство участника](CONTRIBUTING.ru.md)
- Уязвимости безопасности: [Правила безопасности](SECURITY.ru.md)

## Лицензия

Разработано в **Asmblyr**. Распространяется под лицензией [MIT](LICENSE).
Зависимости сохраняют собственные лицензии. Опциональный локальный MinIO
распространяется под AGPL. Логотип использует Geist под
[SIL OFL 1.1](apps/ui/src/app/fonts/OFL.txt).
