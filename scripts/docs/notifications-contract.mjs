const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required,
});
const string = { type: "string" };
const uuid = { type: "string", format: "uuid" };
const timestamp = { type: "string", format: "date-time" };
const nullableString = { type: ["string", "null"] };
const nullableUuid = { type: ["string", "null"], format: "uuid" };
const categoryEnum = {
  type: "string",
  enum: ["comment", "mention", "assignment", "workflow", "action", "system"],
};
const adaptiveCard = {
  type: ["object", "null"],
  description:
    "Безопасное подмножество Adaptive Card v1.5 (TextBlock, FactSet, ColumnSet, Container, Badge, Image, Input.*, Action.Execute, Action.Navigate)",
};
const notification = object({
  id: uuid,
  source: string,
  category: categoryEnum,
  title: nullableString,
  panelId: nullableString,
  targetId: nullableString,
  collection: string,
  collectionDisplayName: nullableString,
  item: string,
  itemLabel: nullableString,
  actorId: nullableUuid,
  actorName: nullableString,
  preview: { type: "string", maxLength: 300 },
  card: adaptiveCard,
  createdAt: timestamp,
  readAt: { type: ["string", "null"], format: "date-time" },
});
const noContent = { description: "Прочитано" };

export function notificationsContract(key) {
  if (key === "GET /notifications") {
    return {
      parameters: [
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 200, default: 50 },
        },
        {
          name: "unreadOnly",
          in: "query",
          schema: { type: "boolean", default: false },
        },
        {
          name: "category",
          in: "query",
          schema: categoryEnum,
        },
        {
          name: "source",
          in: "query",
          schema: { type: "string", pattern: "^[a-z][a-z0-9_-]{0,62}$" },
        },
      ],
      responses: {
        200: {
          description:
            "Последние доступные уведомления; до 200 на пользователя",
          content: {
            "application/json": {
              schema: object({
                data: { type: "array", items: notification },
                unread: { type: "integer", minimum: 0 },
                total: { type: "integer", minimum: 0 },
                readBefore: timestamp,
              }),
            },
          },
        },
      },
    };
  }
  if (key === "POST /notifications/:id/read") {
    return {
      parameters: [{ name: "id", in: "path", required: true, schema: uuid }],
      responses: {
        204: noContent,
        404: {
          description: "Уведомление чужое, отсутствует или запись недоступна",
        },
      },
    };
  }
  if (key === "POST /notifications/read-all") {
    return {
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: object(
              {
                before: {
                  ...timestamp,
                  description:
                    "readBefore из ответа списка; проверяется по часам PostgreSQL",
                },
                source: {
                  type: "string",
                  pattern: "^[a-z][a-z0-9_-]{0,62}$",
                },
                category: categoryEnum,
              },
              ["before"],
            ),
          },
        },
      },
      responses: {
        204: noContent,
        400: { description: "Некорректная граница снимка или фильтр" },
      },
    };
  }
  if (key === "POST /notifications/:id/actions/:actionId") {
    return {
      parameters: [
        { name: "id", in: "path", required: true, schema: uuid },
        {
          name: "actionId",
          in: "path",
          required: true,
          schema: { type: "string", pattern: "^[a-zA-Z][a-zA-Z0-9_-]{0,63}$" },
        },
      ],
      requestBody: {
        required: false,
        content: {
          "application/json": {
            schema: object(
              {
                inputs: {
                  type: "object",
                  additionalProperties: true,
                  description:
                    "Значения полей Input.* из Adaptive Card уведомления",
                },
              },
              [],
            ),
          },
        },
      },
      responses: {
        200: {
          description: "Действие Adaptive Card выполнено",
          content: {
            "application/json": {
              schema: object(
                {
                  status: { type: "string", enum: ["ok"] },
                  message: string,
                  notification: {
                    oneOf: [notification, { type: "null" }],
                  },
                },
                ["status", "notification"],
              ),
            },
          },
        },
        400: { description: "Некорректные входные данные карточки" },
        403: { description: "Недостаточно прав на целевую операцию" },
        404: { description: "Уведомление или действие недоступны" },
      },
    };
  }
  const categoryPrefs = object({
    comment: { type: "boolean" },
    mention: { type: "boolean" },
    assignment: { type: "boolean" },
    workflow: { type: "boolean" },
    action: { type: "boolean" },
    system: { type: "boolean" },
  });
  const preferencesSchema = object({
    webPushEnabled: { type: "boolean" },
    browserAlertsEnabled: { type: "boolean" },
    hidePreview: { type: "boolean" },
    categories: categoryPrefs,
  });
  const pushSummary = object({
    id: uuid,
    deviceLabel: nullableString,
    endpointOrigin: string,
    createdAt: timestamp,
    lastUsedAt: { type: ["string", "null"], format: "date-time" },
    lastError: nullableString,
  });
  if (key === "GET /notifications/preferences") {
    return {
      responses: {
        200: {
          description: "Личные настройки каналов и категорий уведомлений",
          content: { "application/json": { schema: preferencesSchema } },
        },
      },
    };
  }
  if (key === "PUT /notifications/preferences") {
    return {
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: object(
              {
                webPushEnabled: { type: "boolean" },
                browserAlertsEnabled: { type: "boolean" },
                hidePreview: { type: "boolean" },
                categories: object(
                  {
                    comment: { type: "boolean" },
                    mention: { type: "boolean" },
                    assignment: { type: "boolean" },
                    workflow: { type: "boolean" },
                    action: { type: "boolean" },
                    system: { type: "boolean" },
                  },
                  [],
                ),
              },
              [],
            ),
          },
        },
      },
      responses: {
        200: {
          description: "Обновлённые настройки каналов уведомлений",
          content: { "application/json": { schema: preferencesSchema } },
        },
        400: { description: "Некорректные параметры настроек уведомлений" },
      },
    };
  }
  if (key === "GET /notifications/push/config") {
    return {
      responses: {
        200: {
          description: "Публичный VAPID-ключ для подписки браузера",
          content: {
            "application/json": {
              schema: object({
                supported: { type: "boolean" },
                vapidPublicKey: string,
              }),
            },
          },
        },
      },
    };
  }
  if (key === "GET /notifications/push/subscriptions") {
    return {
      responses: {
        200: {
          description: "Список подключённых браузерных устройств",
          content: {
            "application/json": {
              schema: object({
                data: { type: "array", items: pushSummary },
              }),
            },
          },
        },
      },
    };
  }
  if (key === "POST /notifications/push/subscriptions") {
    return {
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: object(
              {
                endpoint: string,
                keys: object({ p256dh: string, auth: string }),
                deviceLabel: { type: "string", maxLength: 120 },
              },
              ["endpoint", "keys"],
            ),
          },
        },
      },
      responses: {
        201: {
          description: "Подписка браузера сохранена",
          content: {
            "application/json": {
              schema: object({ data: pushSummary }),
            },
          },
        },
        400: { description: "Некорректный URL или ключи Web Push" },
      },
    };
  }
  if (key === "DELETE /notifications/push/subscriptions/:id") {
    return {
      parameters: [{ name: "id", in: "path", required: true, schema: uuid }],
      responses: {
        204: { description: "Подписка удалена" },
        404: {
          description:
            "Подписка отсутствует или принадлежит другому пользователю",
        },
      },
    };
  }
  if (key === "POST /notifications/push/test") {
    return {
      requestBody: {
        required: false,
        content: {
          "application/json": {
            schema: object({ subscriptionId: uuid }, []),
          },
        },
      },
      responses: {
        200: {
          description: "Результат отправки тестового Web Push",
          content: {
            "application/json": {
              schema: object({
                sent: { type: "integer", minimum: 0 },
                failed: { type: "integer", minimum: 0 },
                removed: { type: "integer", minimum: 0 },
              }),
            },
          },
        },
      },
    };
  }
}
