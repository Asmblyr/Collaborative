"use client";

import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Checkbox } from "@asmblyr-collaborative/kit/ui/checkbox";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import { Switch } from "@asmblyr-collaborative/kit/ui/switch";
import type { TrackerQueueRule, TrackerReadScope } from "../../shared/types.ts";
import type { CollaborativePolicyOption } from "../api/tracker.ts";

interface QueueRuleCardProps {
  rule: TrackerQueueRule;
  policies: readonly CollaborativePolicyOption[];
  onChange(next: TrackerQueueRule): void;
  onRemove(): void;
}

function togglePolicy(list: readonly string[], policyId: string): string[] {
  return list.includes(policyId)
    ? list.filter((entry) => entry !== policyId)
    : [...list, policyId];
}

export function QueueRuleCard({
  rule,
  policies,
  onChange,
  onRemove,
}: QueueRuleCardProps) {
  return (
    <div className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant={rule.enabled ? "default" : "secondary"}>
            {rule.queueKey}
          </Badge>
          <span className="text-sm font-medium">
            {rule.displayName || rule.queueKey}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={rule.enabled}
              onCheckedChange={(checked) =>
                onChange({ ...rule, enabled: checked })
              }
            />
            Включена
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={onRemove}
          >
            Удалить
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Режим чтения (readScope)</Label>
          <Select
            value={rule.readScope}
            onValueChange={(value) =>
              onChange({ ...rule, readScope: value as TrackerReadScope })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Только создание (без чтения)</SelectItem>
              <SelectItem value="own_only">
                Только свои задачи (по email)
              </SelectItem>
              <SelectItem value="queue">Вся очередь (по политикам)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Тип задачи по умолчанию</Label>
          <Input
            placeholder="task"
            value={rule.defaultIssueType ?? ""}
            onChange={(event) =>
              onChange({
                ...rule,
                defaultIssueType: event.target.value.trim() || undefined,
              })
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Приоритет по умолчанию</Label>
          <Input
            placeholder="normal"
            value={rule.defaultPriority ?? ""}
            onChange={(event) =>
              onChange({
                ...rule,
                defaultPriority: event.target.value.trim() || undefined,
              })
            }
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
          <p className="text-xs font-medium">
            Политики на чтение ({rule.readPolicyIds.length})
          </p>
          {policies.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Политики не найдены (доступ только superuser).
            </p>
          ) : (
            <div className="grid max-h-36 gap-1.5 overflow-y-auto">
              {policies.map((policy) => (
                <label
                  key={policy.id}
                  className="flex items-center gap-2 text-xs"
                >
                  <Checkbox
                    checked={rule.readPolicyIds.includes(policy.id)}
                    onCheckedChange={() =>
                      onChange({
                        ...rule,
                        readPolicyIds: togglePolicy(
                          rule.readPolicyIds,
                          policy.id,
                        ),
                      })
                    }
                  />
                  <span>{policy.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
          <p className="text-xs font-medium">
            Политики на создание ({rule.createPolicyIds.length})
          </p>
          {policies.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Политики не найдены (доступ только superuser).
            </p>
          ) : (
            <div className="grid max-h-36 gap-1.5 overflow-y-auto">
              {policies.map((policy) => (
                <label
                  key={policy.id}
                  className="flex items-center gap-2 text-xs"
                >
                  <Checkbox
                    checked={rule.createPolicyIds.includes(policy.id)}
                    onCheckedChange={() =>
                      onChange({
                        ...rule,
                        createPolicyIds: togglePolicy(
                          rule.createPolicyIds,
                          policy.id,
                        ),
                      })
                    }
                  />
                  <span>{policy.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs">
            Скрывать задачи с тегами (через запятую)
          </Label>
          <Input
            placeholder="confidential, private, exec"
            value={rule.excludeTags.join(", ")}
            onChange={(event) =>
              onChange({
                ...rule,
                excludeTags: event.target.value
                  .split(",")
                  .map((t) => t.trim().toLowerCase())
                  .filter(Boolean),
              })
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">
            Разрешённые доп. поля Трекера для create-issue (через запятую)
          </Label>
          <Input
            placeholder="components, sprint"
            value={rule.allowedCustomFields.join(", ")}
            onChange={(event) =>
              onChange({
                ...rule,
                allowedCustomFields: event.target.value
                  .split(",")
                  .map((f) => f.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-6 border-t pt-3 text-xs">
        <label className="flex items-center gap-2">
          <Switch
            checked={rule.allowMcpRead}
            onCheckedChange={(checked) =>
              onChange({ ...rule, allowMcpRead: checked })
            }
          />
          Чтение через MCP / AI-ассистента
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={rule.allowPluginCreate}
            onCheckedChange={(checked) =>
              onChange({ ...rule, allowPluginCreate: checked })
            }
          />
          Создание из других плагинов
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={rule.appendActorFooter}
            onCheckedChange={(checked) =>
              onChange({ ...rule, appendActorFooter: checked })
            }
          />
          Добавлять подпись Collaborative и автора
        </label>
      </div>
    </div>
  );
}
