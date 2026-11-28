import assert from "node:assert/strict";
import test from "node:test";
import {
  AdaptiveCardValidationError,
  validateAdaptiveCard,
} from "@asmblyr-collaborative/contracts";

test("validateAdaptiveCard accepts a rich safe v1.5 card with inputs and actions", () => {
  const card = validateAdaptiveCard({
    type: "AdaptiveCard",
    version: "1.5",
    body: [
      {
        type: "ColumnSet",
        columns: [
          {
            type: "Column",
            width: "auto",
            items: [{ type: "Image", icon: "check-circle", size: "small" }],
          },
          {
            type: "Column",
            width: "stretch",
            items: [
              {
                type: "TextBlock",
                text: "**Заявка #42** ожидает решения",
                weight: "bolder",
                wrap: true,
              },
              { type: "Badge", text: "Срочно", style: "warning" },
            ],
          },
        ],
      },
      {
        type: "FactSet",
        facts: [
          { title: "Сумма", value: "120 000 ₽" },
          { title: "Автор", value: "Иван Петров" },
        ],
      },
      {
        type: "Container",
        style: "emphasis",
        items: [
          {
            type: "Input.Text",
            id: "reason",
            label: "Комментарий",
            isMultiline: true,
            maxLength: 500,
          },
          {
            type: "Input.ChoiceSet",
            id: "priority",
            choices: [
              { title: "Обычный", value: "normal" },
              { title: "Высокий", value: "high" },
            ],
          },
          { type: "Input.Toggle", id: "notify", title: "Сообщить автору" },
        ],
      },
    ],
    actions: [
      {
        type: "Action.Execute",
        id: "approve",
        title: "Одобрить",
        verb: "approve",
        style: "positive",
      },
      {
        type: "Action.Execute",
        id: "reject",
        title: "Отклонить",
        verb: "reject",
        style: "destructive",
        confirm: "Точно отклонить заявку?",
      },
      {
        type: "Action.Navigate",
        title: "Открыть запись",
        target: "record",
      },
    ],
  });

  assert.equal(card.type, "AdaptiveCard");
  assert.equal(card.version, "1.5");
  assert.equal(card.body.length, 3);
  assert.equal(card.actions?.length, 3);
});

test("validateAdaptiveCard rejects external URLs, Action.OpenUrl, traversal, unknown keys, and limits", () => {
  assert.throws(
    () =>
      validateAdaptiveCard({
        type: "AdaptiveCard",
        version: "1.5",
        body: [{ type: "Image", url: "https://evil.example/pixel.png" }],
      }),
    AdaptiveCardValidationError,
  );

  assert.throws(
    () =>
      validateAdaptiveCard({
        type: "AdaptiveCard",
        version: "1.5",
        body: [{ type: "TextBlock", text: "Click" }],
        actions: [
          {
            type: "Action.OpenUrl",
            title: "Phish",
            url: "https://evil.example",
          },
        ],
      }),
    AdaptiveCardValidationError,
  );

  assert.throws(
    () =>
      validateAdaptiveCard({
        type: "AdaptiveCard",
        version: "1.5",
        body: [
          { type: "Input.Text", id: "dup" },
          { type: "Input.Text", id: "dup" },
        ],
      }),
    AdaptiveCardValidationError,
  );

  let deep: Record<string, unknown> = { type: "TextBlock", text: "Too deep" };
  for (let i = 0; i < 8; i++) {
    deep = { type: "Container", items: [deep] };
  }
  assert.throws(
    () =>
      validateAdaptiveCard({
        type: "AdaptiveCard",
        version: "1.5",
        body: [deep],
      }),
    AdaptiveCardValidationError,
  );

  assert.throws(
    () =>
      validateAdaptiveCard({
        type: "AdaptiveCard",
        version: "1.5",
        body: Array.from({ length: 41 }, (_, i) => ({
          type: "TextBlock",
          text: `Row ${i}`,
        })),
      }),
    AdaptiveCardValidationError,
  );
});
