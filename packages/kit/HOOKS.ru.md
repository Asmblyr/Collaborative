<a id="hooks-and-settings"></a>

# Hooks и настройки

<!-- languages -->

[English](HOOKS.md) · [Русский](HOOKS.ru.md)

<!-- /languages -->

`plugin.ts` остаётся `definePlugin({})`. Core обнаруживает дополнительные файлы
автоматически. Возможности объявляются и разрешаются по [контракту capabilities](CAPABILITIES.ru.md).

<a id="transactional-hooks"></a>

## Транзакционные hooks

Каждый файл непосредственно в `server/hooks/` экспортирует один обработчик:

```ts
import { defineHook } from "@asmblyr-collaborative/kit";

export default defineHook("items.delete", async (event, context) => {
  context.logger.info("Record removed", {
    collection: event.collection,
    itemId: event.itemId,
  });
});
```

Пример очистки с пагинацией: `packages/plugin-comments/server/services/cleanup.ts`.
Не создавайте реестр hooks в `plugin.ts`.

| Событие              | Данные                                 |
| -------------------- | -------------------------------------- |
| `items.create`       | `collection`, `collectionId`, `itemId` |
| `items.update`       | `collection`, `collectionId`, `itemId` |
| `items.delete`       | `collection`, `collectionId`, `itemId` |
| `collections.delete` | `collection`, `collectionId`           |

`collectionId` — стабильный ID экземпляра коллекции; имя может впоследствии
принадлежать другой коллекции. `itemId` — строковое представление сохранённого ключа.
Скрытые значения полей в событие не попадают. Контекст предоставляет actor,
requestId, logger, reader `items`, разрешённый `storage`, настройки пакета и
(при одобренной возможности `notifications`) транзакционный `notifications`
(`publish`, `update`, `remove`).
Reader использует права исходного пользователя; удалённую запись уже не прочитать.

Событие вызывается после мутации и записи истории, **до commit**. Hook выполняется
в той же транзакции, включая работу с `storage` и публикацию inbox-уведомлений.
Ошибка прерывает операцию и откатывает данные, историю, уведомления и изменения
предыдущих hooks. Обработчики выполняются последовательно: порядок пакетов в
конфигурации, затем имена файлов по порядку кодовых единиц строки. Source и
production используют один порядок.
Нельзя рассчитывать, что внешний HTTP-вызов откатится вместе с БД. Внешние
эффекты и гарантированная доставка после commit пока не поддержаны.
Каждый вызов сервиса обязательно нужно `await`-ить.

HTTP items, Kit, MCP, массовые изменения, операции связей и сохранение черновика
используют общую границу мутаций. Нет событий для update без изменений, прямого
SQL, каскадных действий PostgreSQL и записей в `asmblyr_`/`plugin_`. Исключение
внутренних коллекций предотвращает рекурсию при очистке собственного хранилища.
Отключённый плагин не получает события; его данные сохраняются.

Production export: `"./hooks": "./dist/hooks.json"`.
Сборщик создаёт индекс; вручную поддерживать его не нужно.
В `server/hooks` допустимы только непосредственные `.ts`-файлы без symlinks;
вспомогательный код размещается в `server/services` или другой соседней папке.

<a id="record-bound-data"></a>

## Работа с данными, привязанными к записи

В обычном endpoint `context.withRecord(collection, id, async context => ...)`
проверяет право чтения, удерживает разделяемую блокировку записи и выполняет callback
в транзакции. Используйте **контекст callback** для своего `storage`: он участвует
в той же транзакции. Это позволяет сохранять комментарий и исключить одновременное
удаление его целевой записи. Метод требует `items.read`; в model handlers его нет.
В callback не выполняйте длительную внешнюю работу и не сохраняйте контекст наружу.

<a id="settings"></a>

## Настройки

Файл `server/settings.ts`:

```ts
import { defineSettings } from "@asmblyr-collaborative/kit";

export default defineSettings({
  title: "Комментарии",
  fields: {
    allowNewComments: {
      type: "boolean",
      label: "Разрешить новые комментарии",
      default: true,
    },
  },
});
```

Использование в endpoint, model handler или hook:

```ts
const options = useSettings(context, settings);
// options.allowNewComments имеет тип boolean.
```

Поддержаны boolean, строка с maxLength, число с min/max/integer, select со списком
вариантов. Core проверяет декларацию, default и каждое сохраняемое значение.
Неизвестные поля, пропущенные значения и неявное приведение типов не допускаются.
До 40 полей и 32 000 символов JSON значений. Это обычные настройки, не секреты.

Production export: `"./settings": "./dist/server/settings.js"`.
Настройки доступны через `/settings/plugins/:namespace` и форму **Настройки → Расширения**:
чтение требует `plugins/read` (либо `plugins/update`), запись — `plugins/update`;
superuser также имеет доступ. PUT принимает `{ values, revision }`; устаревшая
revision возвращает 409, сохраняя черновик в UI. `null` обозначает ещё не сохранённые
значения по умолчанию. Кнопка «По умолчанию» меняет черновик до явного сохранения.

Значения хранятся в `asmblyr_settings` под ключом `plugin:<namespace>`.
Изменения действуют для новых запросов без перезапуска; в журнале безопасности
сохраняются автор, namespace и имена изменённых настроек, без копирования значений.
Новые поля получают default, удалённые игнорируются. Несовместимое изменение типа
или диапазона существующей настройки требует предварительного обновления её значения:
Core отклоняет неверное сохранённое значение и не исправляет его молча.
