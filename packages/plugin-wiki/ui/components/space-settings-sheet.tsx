"use client";

import { useEffect, useState } from "react";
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
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@asmblyr-collaborative/kit/ui/sheet";
import { Switch } from "@asmblyr-collaborative/kit/ui/switch";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import type {
  WikiSpaceSummary,
  WikiSpaceVisibility,
} from "../../shared/types.ts";
import type { WikiPolicyOption } from "../api/wiki.ts";

export interface SpaceFormValue {
  title: string;
  slug: string;
  description: string;
  visibility: WikiSpaceVisibility;
  readPolicyIds: string[];
  editPolicyIds: string[];
  archived: boolean;
}

export function SpaceSettingsSheet({
  open,
  space,
  policies,
  saving,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  space: WikiSpaceSummary | null;
  policies: WikiPolicyOption[];
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (values: SpaceFormValue) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] =
    useState<WikiSpaceVisibility>("authenticated");
  const [readPolicyIds, setReadPolicyIds] = useState<string[]>([]);
  const [editPolicyIds, setEditPolicyIds] = useState<string[]>([]);
  const [archived, setArchived] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (space) {
      setTitle(space.title);
      setSlug(space.slug);
      setDescription(space.description);
      setVisibility(space.visibility);
      setReadPolicyIds(space.readPolicyIds);
      setEditPolicyIds(space.editPolicyIds);
      setArchived(space.archived);
    } else {
      setTitle("");
      setSlug("");
      setDescription("");
      setVisibility("authenticated");
      setReadPolicyIds([]);
      setEditPolicyIds([]);
      setArchived(false);
    }
  }, [open, space]);

  function togglePolicy(
    list: string[],
    setter: (next: string[]) => void,
    policyId: string,
  ) {
    setter(
      list.includes(policyId)
        ? list.filter((id) => id !== policyId)
        : [...list, policyId],
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      return;
    }
    await onSave({
      title: title.trim(),
      slug: slug.trim(),
      description: description.trim(),
      visibility,
      readPolicyIds,
      editPolicyIds,
      archived,
    });
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>
            {space ? "Настройки пространства" : "Новое пространство Вики"}
          </SheetTitle>
        </SheetHeader>
        <SheetBody>
          <form
            className="space-y-4"
            onSubmit={(event) => void handleSubmit(event)}
          >
            <div className="space-y-1.5">
              <Label htmlFor="wiki-space-title">Название</Label>
              <Input
                id="wiki-space-title"
                required
                value={title}
                placeholder="Например: База знаний команды"
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wiki-space-slug">Слаг (адрес)</Label>
              <Input
                id="wiki-space-slug"
                value={slug}
                placeholder="Автоматически из названия"
                onChange={(event) => setSlug(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wiki-space-desc">Описание</Label>
              <Textarea
                id="wiki-space-desc"
                rows={2}
                value={description}
                placeholder="О чём это пространство…"
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Видимость</Label>
              <Select
                value={visibility}
                onValueChange={(value) =>
                  setVisibility(value as WikiSpaceVisibility)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="authenticated">
                    Все авторизованные пользователи
                  </SelectItem>
                  <SelectItem value="restricted">
                    Только выбранные политики
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {visibility === "restricted" && (
              <div className="space-y-2 rounded-lg border p-3">
                <Label className="text-xs">Политики чтения</Label>
                {policies.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Список политик недоступен или пуст.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {policies.map((policy) => (
                      <label
                        key={policy.id}
                        className="flex cursor-pointer items-center gap-2 text-sm"
                      >
                        <Checkbox
                          checked={readPolicyIds.includes(policy.id)}
                          onCheckedChange={() =>
                            togglePolicy(
                              readPolicyIds,
                              setReadPolicyIds,
                              policy.id,
                            )
                          }
                        />
                        <span>{policy.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 rounded-lg border p-3">
              <Label className="text-xs">
                Политики редактирования (создание, правка, публикация страниц)
              </Label>
              {policies.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Редактировать смогут только администраторы.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {policies.map((policy) => (
                    <label
                      key={policy.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={editPolicyIds.includes(policy.id)}
                        onCheckedChange={() =>
                          togglePolicy(
                            editPolicyIds,
                            setEditPolicyIds,
                            policy.id,
                          )
                        }
                      />
                      <span>{policy.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {space && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <Label htmlFor="wiki-space-archived">Архивировать</Label>
                  <p className="text-xs text-muted-foreground">
                    Скроет пространство от обычных пользователей без удаления
                    страниц.
                  </p>
                </div>
                <Switch
                  id="wiki-space-archived"
                  checked={archived}
                  onCheckedChange={setArchived}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={saving || !title.trim()}
              >
                {saving
                  ? "Сохранение…"
                  : space
                    ? "Сохранить"
                    : "Создать пространство"}
              </Button>
            </div>
          </form>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
