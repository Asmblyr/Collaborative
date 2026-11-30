import type {
  PluginSettingField,
  PluginSettingValue,
} from "@asmblyr-collaborative/contracts";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Checkbox } from "@asmblyr-collaborative/kit/ui/checkbox";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import { usePluginTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useUiCopy } from "@/lib/ui-copy";

interface SettingInputProps {
  id: string;
  namespace: string;
  name: string;
  field: PluginSettingField;
  value: PluginSettingValue | undefined;
  secretConfigured?: boolean;
  secretDraft?: string | null;
  onChange(value: PluginSettingValue): void;
  onSecretChange?(value: string | null | undefined): void;
}

export function SettingInput({
  id,
  namespace,
  name,
  field,
  value,
  secretConfigured = false,
  secretDraft,
  onChange,
  onSecretChange,
}: SettingInputProps) {
  const copy = useUiCopy();
  const { t } = usePluginTranslations(namespace);
  const describedBy = field.description ? `${id}-description` : undefined;
  if (field.type === "secret") {
    const clearing = secretDraft === null;
    const nextValue = typeof secretDraft === "string" ? secretDraft : "";
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Badge
            variant={secretConfigured && !clearing ? "default" : "secondary"}
          >
            {clearing
              ? copy("Будет удалён при сохранении")
              : secretConfigured
                ? copy("Секрет сохранён")
                : copy("Не задан")}
          </Badge>
          {secretConfigured && !clearing && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs text-destructive"
              onClick={() => onSecretChange?.(null)}
            >
              {copy("Очистить")}
            </Button>
          )}
          {clearing && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={() => onSecretChange?.(undefined)}
            >
              {copy("Оставить прежний")}
            </Button>
          )}
        </div>
        <Input
          id={id}
          aria-describedby={describedBy}
          type="password"
          autoComplete="new-password"
          placeholder={
            secretConfigured
              ? copy("Введите новое значение для замены")
              : copy("Введите значение секрета")
          }
          value={nextValue}
          maxLength={field.maxLength}
          onChange={(event) => {
            const raw = event.target.value;
            onSecretChange?.(raw ? raw : undefined);
          }}
        />
      </div>
    );
  }
  if (field.type === "json") {
    return (
      <textarea
        id={id}
        aria-describedby={describedBy}
        rows={5}
        maxLength={field.maxLength}
        className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.type === "boolean") {
    return (
      <Checkbox
        id={id}
        aria-describedby={describedBy}
        checked={value === true}
        onCheckedChange={(checked) => onChange(checked === true)}
      />
    );
  }
  if (field.type === "select") {
    return (
      <Select
        value={String(value ?? "")}
        onValueChange={onChange}
      >
        <SelectTrigger
          id={id}
          aria-describedby={describedBy}
          className="w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
            >
              {t(`settings.${name}.options.${option.value}`, option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field.type === "number") {
    return (
      <Input
        id={id}
        aria-describedby={describedBy}
        type="number"
        required
        min={field.min}
        max={field.max}
        step={field.integer ? 1 : "any"}
        value={String(value ?? "")}
        onChange={(event) =>
          onChange(event.target.value === "" ? "" : Number(event.target.value))
        }
      />
    );
  }
  return (
    <Input
      id={id}
      aria-describedby={describedBy}
      value={String(value ?? "")}
      maxLength={field.maxLength}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
