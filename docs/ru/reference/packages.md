<a id="sdk-packages"></a>

# Пакеты SDK

В npm доступны четыре MIT-пакета версии `0.1.0`:

| Пакет                     | Назначение                                                        | Файлы             |
| ------------------------- | ----------------------------------------------------------------- | ----------------- |
| @asmblyr/quorum-contracts | Общие HTTP-контракты и каталоги переводов                         | src, locales      |
| @asmblyr/quorum-sdk       | HTTP-клиент, fluent-запросы, методы плагинов, отдельный генератор | dist              |
| @asmblyr/quorum-cli       | asm connect, generate, schema pull/check                          | src               |
| @asmblyr/quorum-kit       | Плагины, model-контракты, UI и сборщик                            | dist, bin, styles |

Архивы также содержат package metadata, README и MIT-лицензию. Явные списки файлов
исключают тесты, локальную конфигурацию и промежуточную работу. Обычные релизы
`0.x.y` публикуются под тегом `latest`; опциональные пререлизы (`-rc.N` / `-beta.N`)
— под `next` или `beta`.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm packages:check
```

Проверка сохраняет архивы в игнорируемой .local-data/packages, проверяет содержимое
и устанавливает их в одноразовый проект вне workspace. Локальные overrides связывают
упакованные зависимости; настоящие package metadata содержат обычные версии.
Проверяются генерация CLI, offline-сверка, стандартная компиляция TypeScript,
fluent/плагинные вызовы и экспорты Kit. Проверка не обращается к установке Collaborative
и ничего не публикует. Для внешних зависимостей нужен npm registry. Убедитесь, что
CI запускает эту проверку.

Для потребителя:

```sh
npm install @asmblyr/quorum-sdk
npm install --save-dev @asmblyr/quorum-cli
npx asm connect --url https://quorum.example.test
npx asm generate
npx asm schema check --offline
```

Для локальной разработки используйте workspace-команды или проверенные архивы.
[CLI](cli-guide.md) описывает согласие в браузере, CI-креды и файлы,
[SDK](sdk-guide.md) — рабочий клиент. Особый компилятор или плагин сборщика не нужен.

<a id="release-procedure"></a>

## Публикация

Это отдельное действие сопровождающего. Выполните проверки и сборку, изучите архивы,
опубликуйте `contracts`, затем `sdk`/`kit`, затем `cli`. Обновляйте все четыре версии
синхронно и пересобирайте lockfile до упаковки. Обычные SemVer-релизы (`X.Y.Z`)
публикуются под `latest`, а пререлизы (`-rc.N` / `-beta.N`) — под `next` / `beta`.

Для автоматизации задайте гранулярный npm-токен организации в GitHub Actions
секрете `NPM_TOKEN` (с доступом ко всем пакетам `@asmblyr/*`) или настройте
trusted publisher на каждый пакет для `Asmblyr/quorum` и `publish-packages.yml`.
С правом `id-token: write` npm добавляет provenance в обоих режимах. Ручной
`publish-packages.yml` проверяет и публикует согласованную бету по зависимостям
из `main`; он не запускается при push/PR.

Частично опубликованный выпуск автоматически не откатывается: версии неизменяемы.
Перед повтором проверьте npm. См. [trusted publishers](https://docs.npmjs.com/trusted-publishers/).
