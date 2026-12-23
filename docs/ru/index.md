---
layout: home
title: Quorum — Self-hosted альтернатива Airtable на PostgreSQL
titleTemplate: false
description: Открытое рабочее пространство на PostgreSQL с живой совместной работой, блокировкой полей, RBAC до поля, встроенным OIDC IdP, ИИ-ассистентом с MCP и TypeScript SDK от Asmblyr.

hero:
  name: Quorum
  text: Self-hosted альтернатива Airtable на PostgreSQL
  tagline: Совместная работа с блокировкой полей, гранулярный RBAC до поля и строки, встроенный OIDC IdP и ИИ-ассистент с MCP — проект Asmblyr.
  image:
    light: /assets/brand/quorum-symbol.svg
    dark: /assets/brand/quorum-symbol-dark.svg
    alt: Эмблема Quorum Active Grid
  actions:
    - theme: brand
      text: Быстрый старт
      link: /ru/guide/getting-started
    - theme: alt
      text: Docker и Helm
      link: /ru/guide/deployment
    - theme: alt
      text: GitHub
      link: https://github.com/Asmblyr/quorum

features:
  - title: Живое присутствие и блокировка полей
    details: Видно, кто открыл запись и какое поле редактирует прямо сейчас, с мягкими блокировками и аккуратным разбором конфликтов между репликами.
    link: /ru/features/realtime
    linkText: Совместная работа
  - title: RBAC до уровня поля и строки
    details: Моделируйте коллекции, связи, формы и сохранённые виды с политиками доступа, едиными для UI, HTTP API, ИИ-ассистента и MCP.
    link: /ru/features/access
    linkText: Права и политики
  - title: Встроенный OIDC Identity Provider
    details: Вход по passkeys, Google и Yandex SSO, а также подключение внешних сервисов и MCP-клиентов к Quorum как к OAuth/OIDC-провайдеру.
    link: /ru/features/identity
    linkText: Пользователи и SSO
  - title: ИИ-ассистент и внешний MCP
    details: Потоковые ответы с инструментами чтения, явным подтверждением записей, квотами и внешним MCP в границах прав текущего пользователя.
    link: /ru/features/assistant
    linkText: Ассистент и MCP
  - title: Типизированный SDK, CLI и плагины
    details: Генерация строгих TypeScript-типов по живой схеме через @asmblyr/quorum-cli и расширение продукта своими страницами, редакторами и маршрутами.
    link: /ru/reference/sdk-guide
    linkText: SDK и Plugin Kit
  - title: PostgreSQL + S3 без привязки к облаку
    details: Раздельные stateless-контейнеры Core и UI поверх внешних PostgreSQL 17+ и S3, готовые к запуску через Docker Compose и Kubernetes Helm.
    link: /ru/guide/deployment
    linkText: Руководство по деплою
---

<ProductShowcase lang="ru" />

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Быстрый старт</span>
    <h2>Запуск на собственном PostgreSQL за пару минут</h2>
    <p>Поднимите пару образов Core и UI через Docker Compose или Helm и подключайте приложения через опубликованные пакеты <code>@asmblyr/quorum-*</code>.</p>
  </div>
</div>

::: code-group

```sh [Docker Compose]
cp deploy/env.example /private/quorum.env
# Укажите DATABASE_URL, ASMBLYR_SETUP_TOKEN (от 32 символов), AUTH_UI_URL и SECRETS_LOCAL_KEY

export ASMBLYR_CORE_IMAGE=ghcr.io/asmblyr/quorum-core:0.2.1
export ASMBLYR_UI_IMAGE=ghcr.io/asmblyr/quorum-ui:0.2.1
export ASMBLYR_ENV_FILE=/private/quorum.env
docker compose -f deploy/compose.yaml up -d --wait
```

```sh [Kubernetes (Helm)]
helm upgrade --install quorum oci://ghcr.io/asmblyr/charts/quorum \
  --version 0.2.1 \
  --namespace quorum --create-namespace \
  --values /private/quorum-values.yaml \
  --wait --timeout 10m
```

```sh [TypeScript SDK и CLI]
npm install @asmblyr/quorum-sdk
npm install -g @asmblyr/quorum-cli

# Войдите и сгенерируйте строгие типы коллекций по живой установке
asm login https://quorum.example.com
asm generate --out ./src/quorum.generated.ts
```

:::

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Сравнение</span>
    <h2>Чем Quorum отличается от аналогов</h2>
    <p>Честная лицензия MIT без закрытых Enterprise-тарифов на права доступа, блокировки полей, OIDC и MCP.</p>
  </div>
</div>

| Возможность                          | Quorum         | Airtable      | NocoDB        | Baserow       | Directus   |
| ------------------------------------ | -------------- | ------------- | ------------- | ------------- | ---------- |
| Self-hosted и лицензия MIT           | **Да (MIT)**   | Нет (Облако)  | AGPL / EE     | MIT + EE      | BSL 1.1    |
| Блокировки полей и разбор конфликтов | **Из коробки** | Только онлайн | Ограничено    | Только онлайн | Нет        |
| ИИ-ассистент + MCP с правами RBAC    | **Из коробки** | Платно        | Частично      | Платный тариф | Бета       |
| Права на уровне строк и полей        | **Включено**   | Enterprise    | Платный тариф | Платный тариф | Включено   |
| Встроенный OIDC Identity Provider    | **Включено**   | Нет           | Нет           | Нет           | Нет        |
| Нативные RU + EN интерфейс и доки    | **Включено**   | Только EN     | Сообщество    | Сообщество    | Сообщество |

<div class="q-section">
  <div class="q-section-header">
    <span class="q-eyebrow">Документация</span>
    <h2>Все разделы справочника</h2>
    <p>Каждое руководство описывает реальный контракт и его границы. Откройте интерактивный Swagger OpenAPI или перейдите к архитектуре и плагинам.</p>
  </div>

  <div class="q-docs-grid">
    <div class="q-docs-card">
      <h3>Продукт</h3>
      <ul>
        <li><a href="/ru/guide/features">Возможности и ограничения</a></li>
        <li><a href="/ru/features/data">Коллекции и записи</a></li>
        <li><a href="/ru/features/workspaces">Пространства и виды</a></li>
        <li><a href="/ru/features/realtime">Совместная работа</a></li>
        <li><a href="/ru/features/files">Файлы и S3</a></li>
        <li><a href="/ru/features/notifications">Обсуждения и уведомления</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>API, SDK и CLI</h3>
      <ul>
        <li><a href="/ru/reference/http">HTTP API и OpenAPI</a></li>
        <li><a href="/ru/api/index.html" target="_blank" rel="noopener">Интерактивный Swagger UI</a></li>
        <li><a href="/ru/reference/sdk-guide">Руководство по SDK</a></li>
        <li><a href="/ru/reference/cli-guide">CLI и генерация типов</a></li>
        <li><a href="/ru/reference/packages">Опубликованные пакеты npm</a></li>
        <li><a href="/ru/features/external-mcp">Внешний MCP</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>Архитектура и плагины</h3>
      <ul>
        <li><a href="/ru/development/architecture">Архитектура системы</a></li>
        <li><a href="/ru/architecture/realtime">Архитектура Quorum Live</a></li>
        <li><a href="/ru/development/first-extension">Первое расширение</a></li>
        <li><a href="/ru/reference/kit-guide">Руководство по Plugin Kit</a></li>
        <li><a href="/ru/development/assistant-architecture">Архитектура ассистента</a></li>
        <li><a href="/ru/assets/brand/README">Бренд-активы</a></li>
      </ul>
    </div>
    <div class="q-docs-card">
      <h3>Безопасность и эксплуатация</h3>
      <ul>
        <li><a href="/ru/guide/deployment">Развёртывание Docker / Helm</a></li>
        <li><a href="/ru/development/operations">Бэкапы и восстановление</a></li>
        <li><a href="/ru/security/overview">Границы безопасности</a></li>
        <li><a href="/ru/security/access-matrix">Матрица доступа</a></li>
        <li><a href="/ru/features/connections">Подключения и секреты</a></li>
        <li><a href="/ru/features/monitoring">Мониторинг и Sentry</a></li>
      </ul>
    </div>
  </div>
</div>
