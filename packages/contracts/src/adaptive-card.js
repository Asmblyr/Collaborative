export const adaptiveCardLimits = Object.freeze({
  maxBytes: 16_384,
  maxDepth: 6,
  maxElements: 40,
  maxActions: 5,
  maxFacts: 12,
  maxColumns: 4,
  maxChoices: 25,
});

export const allowedCardIcons = Object.freeze([
  "bell",
  "message",
  "at-sign",
  "user-check",
  "check-circle",
  "alert-triangle",
  "info",
  "file-text",
  "sparkles",
  "clock",
]);

const textSizes = new Set(["small", "default", "medium", "large"]);
const textWeights = new Set(["lighter", "default", "bolder"]);
const textColors = new Set([
  "default",
  "dark",
  "light",
  "accent",
  "good",
  "warning",
  "attention",
]);
const spacings = new Set(["none", "small", "default", "medium", "large"]);
const containerStyles = new Set([
  "default",
  "emphasis",
  "accent",
  "good",
  "warning",
  "attention",
]);
const badgeStyles = new Set([
  "default",
  "accent",
  "good",
  "warning",
  "attention",
]);
const actionStyles = new Set(["default", "positive", "destructive"]);
const imageSizes = new Set(["small", "medium", "large"]);
const imageStyles = new Set(["default", "person"]);
const iconSet = new Set(allowedCardIcons);
const verticalAlignments = new Set(["top", "center", "bottom"]);
const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const idPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

export class AdaptiveCardValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AdaptiveCardValidationError";
  }
}

function fail(message) {
  throw new AdaptiveCardValidationError(message);
}

function asRecord(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(`${label} must be an object`);
  }
  return value;
}

function checkAllowedKeys(record, allowed, label) {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      fail(`Unsupported property "${key}" in ${label}`);
    }
  }
}

function requiredString(value, max, label) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    fail(`${label} must be a non-empty string up to ${max} characters`);
  }
  return value;
}

function optionalString(value, max, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > max) {
    fail(`${label} must be a string up to ${max} characters`);
  }
  return value;
}

function optionalBool(value, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    fail(`${label} must be a boolean`);
  }
  return value;
}

function optionalEnum(value, allowed, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !allowed.has(value)) {
    fail(`Invalid ${label}`);
  }
  return value;
}

function stripUndefined(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function validateElement(raw, state, depth) {
  if (depth > adaptiveCardLimits.maxDepth) {
    fail("Adaptive Card exceeds maximum nesting depth");
  }
  state.elements += 1;
  if (state.elements > adaptiveCardLimits.maxElements) {
    fail("Adaptive Card exceeds maximum element count");
  }
  const el = asRecord(raw, "Card element");
  switch (el.type) {
    case "TextBlock": {
      checkAllowedKeys(
        el,
        new Set([
          "type",
          "text",
          "size",
          "weight",
          "color",
          "isSubtle",
          "wrap",
          "maxLines",
          "spacing",
          "separator",
        ]),
        "TextBlock",
      );
      let maxLines;
      if (el.maxLines !== undefined) {
        if (
          typeof el.maxLines !== "number" ||
          !Number.isInteger(el.maxLines) ||
          el.maxLines < 1 ||
          el.maxLines > 20
        ) {
          fail("TextBlock.maxLines must be an integer between 1 and 20");
        }
        maxLines = el.maxLines;
      }
      return stripUndefined({
        type: "TextBlock",
        text: requiredString(el.text, 2000, "TextBlock.text"),
        size: optionalEnum(el.size, textSizes, "TextBlock.size"),
        weight: optionalEnum(el.weight, textWeights, "TextBlock.weight"),
        color: optionalEnum(el.color, textColors, "TextBlock.color"),
        isSubtle: optionalBool(el.isSubtle, "TextBlock.isSubtle"),
        wrap: optionalBool(el.wrap, "TextBlock.wrap"),
        maxLines,
        spacing: optionalEnum(el.spacing, spacings, "TextBlock.spacing"),
        separator: optionalBool(el.separator, "TextBlock.separator"),
      });
    }
    case "FactSet": {
      checkAllowedKeys(
        el,
        new Set(["type", "facts", "spacing", "separator"]),
        "FactSet",
      );
      if (
        !Array.isArray(el.facts) ||
        el.facts.length === 0 ||
        el.facts.length > adaptiveCardLimits.maxFacts
      ) {
        fail(
          `FactSet.facts must contain 1 to ${adaptiveCardLimits.maxFacts} entries`,
        );
      }
      const facts = el.facts.map((entry, idx) => {
        const fact = asRecord(entry, `FactSet.facts[${idx}]`);
        checkAllowedKeys(
          fact,
          new Set(["title", "value"]),
          `FactSet.facts[${idx}]`,
        );
        return {
          title: requiredString(fact.title, 120, `FactSet.facts[${idx}].title`),
          value: requiredString(fact.value, 300, `FactSet.facts[${idx}].value`),
        };
      });
      return stripUndefined({
        type: "FactSet",
        facts,
        spacing: optionalEnum(el.spacing, spacings, "FactSet.spacing"),
        separator: optionalBool(el.separator, "FactSet.separator"),
      });
    }
    case "Badge": {
      checkAllowedKeys(
        el,
        new Set(["type", "text", "style", "appearance", "spacing"]),
        "Badge",
      );
      return stripUndefined({
        type: "Badge",
        text: requiredString(el.text, 64, "Badge.text"),
        style: optionalEnum(el.style, badgeStyles, "Badge.style"),
        appearance: optionalEnum(
          el.appearance,
          new Set(["filled", "tint"]),
          "Badge.appearance",
        ),
        spacing: optionalEnum(el.spacing, spacings, "Badge.spacing"),
      });
    }
    case "Image": {
      checkAllowedKeys(
        el,
        new Set([
          "type",
          "fileId",
          "icon",
          "altText",
          "size",
          "style",
          "spacing",
        ]),
        "Image",
      );
      const hasFile = el.fileId !== undefined;
      const hasIcon = el.icon !== undefined;
      if (hasFile === hasIcon) {
        fail("Image must specify exactly one of fileId or icon");
      }
      let fileId;
      let icon;
      if (hasFile) {
        if (typeof el.fileId !== "string" || !uuidPattern.test(el.fileId)) {
          fail("Image.fileId must be a valid UUID");
        }
        fileId = el.fileId;
      } else {
        icon = optionalEnum(el.icon, iconSet, "Image.icon");
      }
      return stripUndefined({
        type: "Image",
        fileId,
        icon,
        altText: optionalString(el.altText, 120, "Image.altText"),
        size: optionalEnum(el.size, imageSizes, "Image.size"),
        style: optionalEnum(el.style, imageStyles, "Image.style"),
        spacing: optionalEnum(el.spacing, spacings, "Image.spacing"),
      });
    }
    case "Input.Text": {
      checkAllowedKeys(
        el,
        new Set([
          "type",
          "id",
          "label",
          "placeholder",
          "isMultiline",
          "maxLength",
          "isRequired",
          "value",
          "spacing",
        ]),
        "Input.Text",
      );
      const id = validateUniqueId(el.id, state.inputIds, "Input.Text.id");
      let maxLength;
      if (el.maxLength !== undefined) {
        if (
          typeof el.maxLength !== "number" ||
          !Number.isInteger(el.maxLength) ||
          el.maxLength < 1 ||
          el.maxLength > 4000
        ) {
          fail("Input.Text.maxLength must be an integer between 1 and 4000");
        }
        maxLength = el.maxLength;
      }
      return stripUndefined({
        type: "Input.Text",
        id,
        label: optionalString(el.label, 120, "Input.Text.label"),
        placeholder: optionalString(
          el.placeholder,
          160,
          "Input.Text.placeholder",
        ),
        isMultiline: optionalBool(el.isMultiline, "Input.Text.isMultiline"),
        maxLength,
        isRequired: optionalBool(el.isRequired, "Input.Text.isRequired"),
        value: optionalString(el.value, 2000, "Input.Text.value"),
        spacing: optionalEnum(el.spacing, spacings, "Input.Text.spacing"),
      });
    }
    case "Input.ChoiceSet": {
      checkAllowedKeys(
        el,
        new Set([
          "type",
          "id",
          "label",
          "choices",
          "style",
          "isMultiSelect",
          "isRequired",
          "value",
          "spacing",
        ]),
        "Input.ChoiceSet",
      );
      const id = validateUniqueId(el.id, state.inputIds, "Input.ChoiceSet.id");
      if (
        !Array.isArray(el.choices) ||
        el.choices.length === 0 ||
        el.choices.length > adaptiveCardLimits.maxChoices
      ) {
        fail(
          `Input.ChoiceSet.choices must contain 1 to ${adaptiveCardLimits.maxChoices} entries`,
        );
      }
      const choices = el.choices.map((entry, idx) => {
        const choice = asRecord(entry, `Input.ChoiceSet.choices[${idx}]`);
        checkAllowedKeys(
          choice,
          new Set(["title", "value"]),
          `Input.ChoiceSet.choices[${idx}]`,
        );
        return {
          title: requiredString(
            choice.title,
            120,
            `Input.ChoiceSet.choices[${idx}].title`,
          ),
          value: requiredString(
            choice.value,
            120,
            `Input.ChoiceSet.choices[${idx}].value`,
          ),
        };
      });
      return stripUndefined({
        type: "Input.ChoiceSet",
        id,
        label: optionalString(el.label, 120, "Input.ChoiceSet.label"),
        choices,
        style: optionalEnum(
          el.style,
          new Set(["compact", "expanded"]),
          "Input.ChoiceSet.style",
        ),
        isMultiSelect: optionalBool(
          el.isMultiSelect,
          "Input.ChoiceSet.isMultiSelect",
        ),
        isRequired: optionalBool(el.isRequired, "Input.ChoiceSet.isRequired"),
        value: optionalString(el.value, 400, "Input.ChoiceSet.value"),
        spacing: optionalEnum(el.spacing, spacings, "Input.ChoiceSet.spacing"),
      });
    }
    case "Input.Toggle": {
      checkAllowedKeys(
        el,
        new Set([
          "type",
          "id",
          "title",
          "value",
          "valueOn",
          "valueOff",
          "spacing",
        ]),
        "Input.Toggle",
      );
      const id = validateUniqueId(el.id, state.inputIds, "Input.Toggle.id");
      return stripUndefined({
        type: "Input.Toggle",
        id,
        title: requiredString(el.title, 160, "Input.Toggle.title"),
        value: optionalString(el.value, 64, "Input.Toggle.value"),
        valueOn: optionalString(el.valueOn, 64, "Input.Toggle.valueOn"),
        valueOff: optionalString(el.valueOff, 64, "Input.Toggle.valueOff"),
        spacing: optionalEnum(el.spacing, spacings, "Input.Toggle.spacing"),
      });
    }
    case "ColumnSet": {
      checkAllowedKeys(
        el,
        new Set(["type", "columns", "spacing", "separator"]),
        "ColumnSet",
      );
      if (
        !Array.isArray(el.columns) ||
        el.columns.length === 0 ||
        el.columns.length > adaptiveCardLimits.maxColumns
      ) {
        fail(
          `ColumnSet.columns must contain 1 to ${adaptiveCardLimits.maxColumns} columns`,
        );
      }
      const columns = el.columns.map((rawCol, idx) => {
        const col = asRecord(rawCol, `ColumnSet.columns[${idx}]`);
        checkAllowedKeys(
          col,
          new Set(["type", "width", "verticalContentAlignment", "items"]),
          `ColumnSet.columns[${idx}]`,
        );
        if (col.type !== "Column") {
          fail(`ColumnSet.columns[${idx}].type must be "Column"`);
        }
        let width;
        if (col.width !== undefined) {
          if (
            col.width !== "auto" &&
            col.width !== "stretch" &&
            !(
              typeof col.width === "number" &&
              Number.isInteger(col.width) &&
              col.width >= 1 &&
              col.width <= 12
            )
          ) {
            fail(
              `ColumnSet.columns[${idx}].width must be "auto", "stretch", or an integer 1..12`,
            );
          }
          width = col.width;
        }
        if (!Array.isArray(col.items)) {
          fail(`ColumnSet.columns[${idx}].items must be an array`);
        }
        return stripUndefined({
          type: "Column",
          width,
          verticalContentAlignment: optionalEnum(
            col.verticalContentAlignment,
            verticalAlignments,
            `ColumnSet.columns[${idx}].verticalContentAlignment`,
          ),
          items: col.items.map((child) =>
            validateElement(child, state, depth + 1),
          ),
        });
      });
      return stripUndefined({
        type: "ColumnSet",
        columns,
        spacing: optionalEnum(el.spacing, spacings, "ColumnSet.spacing"),
        separator: optionalBool(el.separator, "ColumnSet.separator"),
      });
    }
    case "Container": {
      checkAllowedKeys(
        el,
        new Set(["type", "style", "spacing", "separator", "items"]),
        "Container",
      );
      if (!Array.isArray(el.items) || el.items.length === 0) {
        fail("Container.items must be a non-empty array");
      }
      return stripUndefined({
        type: "Container",
        style: optionalEnum(el.style, containerStyles, "Container.style"),
        spacing: optionalEnum(el.spacing, spacings, "Container.spacing"),
        separator: optionalBool(el.separator, "Container.separator"),
        items: el.items.map((child) =>
          validateElement(child, state, depth + 1),
        ),
      });
    }
    default:
      fail(`Unsupported Adaptive Card element type "${String(el.type)}"`);
  }
}

function validateUniqueId(value, seen, label) {
  if (typeof value !== "string" || !idPattern.test(value)) {
    fail(`${label} must match ${idPattern}`);
  }
  if (seen.has(value)) {
    fail(`Duplicate identifier "${value}" in ${label}`);
  }
  seen.add(value);
  return value;
}

function validateAction(raw, actionIds) {
  const action = asRecord(raw, "Card action");
  if (action.type === "Action.Execute") {
    checkAllowedKeys(
      action,
      new Set([
        "type",
        "id",
        "title",
        "verb",
        "style",
        "associatedInputs",
        "confirm",
      ]),
      "Action.Execute",
    );
    const id = validateUniqueId(action.id, actionIds, "Action.Execute.id");
    const verb = requiredString(action.verb, 64, "Action.Execute.verb");
    if (!idPattern.test(verb)) {
      fail("Action.Execute.verb must be an alphanumeric identifier");
    }
    return stripUndefined({
      type: "Action.Execute",
      id,
      title: requiredString(action.title, 80, "Action.Execute.title"),
      verb,
      style: optionalEnum(action.style, actionStyles, "Action.Execute.style"),
      associatedInputs: optionalEnum(
        action.associatedInputs,
        new Set(["auto", "none"]),
        "Action.Execute.associatedInputs",
      ),
      confirm: optionalString(action.confirm, 240, "Action.Execute.confirm"),
    });
  }
  if (action.type === "Action.Navigate") {
    checkAllowedKeys(
      action,
      new Set(["type", "title", "target", "style"]),
      "Action.Navigate",
    );
    return stripUndefined({
      type: "Action.Navigate",
      title: requiredString(action.title, 80, "Action.Navigate.title"),
      target: optionalEnum(
        action.target,
        new Set(["record", "panel"]),
        "Action.Navigate.target",
      ),
      style: optionalEnum(action.style, actionStyles, "Action.Navigate.style"),
    });
  }
  fail(`Unsupported Adaptive Card action type "${String(action.type)}"`);
}

export function validateAdaptiveCard(input) {
  const card = asRecord(input, "AdaptiveCard");
  checkAllowedKeys(
    card,
    new Set(["type", "version", "body", "actions"]),
    "AdaptiveCard",
  );
  if (card.type !== "AdaptiveCard") {
    fail('AdaptiveCard.type must be "AdaptiveCard"');
  }
  if (card.version !== "1.5") {
    fail('AdaptiveCard.version must be "1.5"');
  }
  if (!Array.isArray(card.body) || card.body.length === 0) {
    fail("AdaptiveCard.body must be a non-empty array");
  }
  const state = { elements: 0, inputIds: new Set() };
  const body = card.body.map((item) => validateElement(item, state, 1));
  let actions;
  if (card.actions !== undefined) {
    if (
      !Array.isArray(card.actions) ||
      card.actions.length > adaptiveCardLimits.maxActions
    ) {
      fail(
        `AdaptiveCard.actions must be an array of at most ${adaptiveCardLimits.maxActions} items`,
      );
    }
    const actionIds = new Set();
    actions = card.actions.map((action) => validateAction(action, actionIds));
  }
  const normalized = stripUndefined({
    type: "AdaptiveCard",
    version: "1.5",
    body,
    actions,
  });
  const encoded = new TextEncoder().encode(JSON.stringify(normalized));
  if (encoded.byteLength > adaptiveCardLimits.maxBytes) {
    fail(
      `AdaptiveCard exceeds maximum size of ${adaptiveCardLimits.maxBytes} bytes`,
    );
  }
  return normalized;
}
