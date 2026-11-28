import type { Knex } from "knex";
import type { AdaptiveCard } from "@asmblyr-collaborative/contracts";
import type { Access } from "../permissions/access.js";
import { listCollections } from "../collections/catalog-repository.js";
import { publishRecordNotification } from "./delivery.js";
import { CORE_NOTIFICATION_SOURCE } from "./repository.js";

const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * Publishes Core assignment notifications for opt-in @users relation fields
 * (presentation.notifyOnAssign === true) without leaking any record field values.
 */
export async function notifyFieldAssignments(
  transaction: Knex.Transaction,
  access: Access | undefined,
  collectionName: string,
  itemId: string,
  eventSequenceId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Promise<void> {
  if (!access || !after || /^(asmblyr_|plugin_)/i.test(collectionName)) {
    return;
  }
  const catalog = await listCollections(transaction);
  const collection = catalog.find((entry) => entry.name === collectionName);
  if (!collection) {
    return;
  }
  const assignableFields = collection.fields.filter(
    (field) =>
      field.relation?.kind === "m2o" &&
      field.relation.collection === "@users" &&
      field.presentation?.notifyOnAssign === true,
  );
  if (!assignableFields.length) {
    return;
  }

  const collectionTitle = collection.displayName || collection.name;

  for (const field of assignableFields) {
    const nextValue = after[field.name];
    const previousValue = before?.[field.name];
    if (
      typeof nextValue !== "string" ||
      !uuidPattern.test(nextValue) ||
      nextValue === previousValue
    ) {
      continue;
    }
    const fieldLabel = field.presentation?.label || field.name;
    const preview =
      `Назначение в поле «${fieldLabel}» (${collectionTitle})`.slice(0, 300);
    const card: AdaptiveCard = {
      type: "AdaptiveCard",
      version: "1.5",
      body: [
        {
          type: "ColumnSet",
          columns: [
            {
              type: "Column",
              width: "auto",
              verticalContentAlignment: "center",
              items: [{ type: "Image", icon: "user-check", size: "small" }],
            },
            {
              type: "Column",
              width: "stretch",
              items: [
                {
                  type: "TextBlock",
                  text: `**Новое назначение** · ${fieldLabel}`,
                  weight: "bolder",
                  wrap: true,
                },
                {
                  type: "Badge",
                  text: collectionTitle,
                  style: "accent",
                  appearance: "tint",
                },
              ],
            },
          ],
        },
        {
          type: "FactSet",
          spacing: "small",
          facts: [
            { title: "Коллекция", value: collectionTitle },
            { title: "Поле", value: fieldLabel },
          ],
        },
      ],
      actions: [
        {
          type: "Action.Navigate",
          title: "Открыть запись",
          target: "record",
          style: "positive",
        },
      ],
    };

    await publishRecordNotification(
      transaction,
      access,
      CORE_NOTIFICATION_SOURCE,
      {
        collection: collectionName,
        item: itemId,
        eventId: `assign_${eventSequenceId}_${field.name}`.slice(0, 128),
        category: "assignment",
        title: `Назначение: ${fieldLabel}`.slice(0, 160),
        preview,
        card,
        audience: "mentions",
        mentionUserIds: [nextValue],
      },
    );
  }
}
