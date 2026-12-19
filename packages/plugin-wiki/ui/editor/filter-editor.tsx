"use client";

import type {
  ItemFilterCondition,
  ItemFilterGroup,
  ItemFilterOperator,
} from "@asmblyr-collaborative/contracts";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import type { WikiCollectionFieldMeta } from "../api/wiki.ts";

const FILTER_OPERATORS: Array<{ value: ItemFilterOperator; label: string }> = [
  { value: "eq", label: "равно" },
  { value: "neq", label: "не равно" },
  { value: "contains", label: "содержит" },
  { value: "gt", label: "больше" },
  { value: "gte", label: "больше или равно" },
  { value: "lt", label: "меньше" },
  { value: "lte", label: "меньше или равно" },
  { value: "isNull", label: "пусто (null)" },
  { value: "notNull", label: "не пусто" },
];

function extractFirstCondition(
  filter: ItemFilterGroup | null | undefined,
): ItemFilterCondition | null {
  if (
    !filter ||
    !Array.isArray(filter.children) ||
    filter.children.length === 0
  ) {
    return null;
  }
  const first = filter.children[0];
  if (first && "field" in first && "op" in first) {
    return first;
  }
  return null;
}

export function InlineFilterEditor({
  fields,
  filter,
  onChange,
}: {
  fields: WikiCollectionFieldMeta[];
  filter: ItemFilterGroup | null | undefined;
  onChange: (next: ItemFilterGroup | null) => void;
}) {
  const condition = extractFirstCondition(filter);
  const fieldName = condition?.field ?? "__none__";
  const op: ItemFilterOperator = condition?.op ?? "eq";
  const rawValue = typeof condition?.value === "string" ? condition.value : "";
  const valueless = op === "isNull" || op === "notNull";

  function update(
    nextField: string,
    nextOp: ItemFilterOperator,
    nextValue: string,
  ) {
    if (!nextField || nextField === "__none__") {
      onChange(null);
      return;
    }
    const needsValue = nextOp !== "isNull" && nextOp !== "notNull";
    onChange({
      logic: "and",
      children: [
        {
          field: nextField,
          op: nextOp,
          ...(needsValue ? { value: nextValue } : {}),
        },
      ],
    });
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">
        Фильтр (опционально)
      </Label>
      <div className="grid gap-2 sm:grid-cols-3">
        <Select
          value={fieldName}
          onValueChange={(value) => update(value, op, rawValue)}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Без фильтра" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Без фильтра</SelectItem>
            {fields.map((field) => (
              <SelectItem
                key={field.name}
                value={field.name}
              >
                {field.presentation?.label || field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={op}
          disabled={fieldName === "__none__"}
          onValueChange={(value) =>
            update(fieldName, value as ItemFilterOperator, rawValue)
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTER_OPERATORS.map((entry) => (
              <SelectItem
                key={entry.value}
                value={entry.value}
              >
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={rawValue}
          disabled={fieldName === "__none__" || valueless}
          placeholder={valueless ? "—" : "Значение"}
          className="h-8 text-xs"
          onChange={(event) => update(fieldName, op, event.target.value)}
        />
      </div>
    </div>
  );
}
