export const notificationCategories = Object.freeze([
  "comment",
  "mention",
  "assignment",
  "workflow",
  "action",
  "system",
]);

const categorySet = new Set(notificationCategories);

export function isNotificationCategory(value) {
  return typeof value === "string" && categorySet.has(value);
}
