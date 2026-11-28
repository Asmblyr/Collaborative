import { Suspense } from "react";
import { NotificationsCenter } from "@/components/notifications/notifications-center";
import { loadCollections } from "@/lib/collections";
import { requireSession } from "@/lib/session";

export default async function NotificationsPage() {
  const { token } = await requireSession("/notifications");
  const catalog = await loadCollections(token);

  return (
    <Suspense>
      <NotificationsCenter collections={catalog.data} />
    </Suspense>
  );
}
