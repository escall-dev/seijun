import { getAuthenticatedUser } from "@/lib/supabase/server"
import { getUserNotificationsAction } from "@/app/actions/notifications"
import { redirect } from "next/navigation"
import { NotificationsView } from "@/components/notifications/notifications-view"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Notifications | Seijun",
  description: "Review past cycle alerts, predictions, and personal reminders.",
}

export default async function NotificationsPage() {
  const user = await getAuthenticatedUser()

  if (!user) {
    redirect("/login?redirect=/notifications")
  }

  const res = await getUserNotificationsAction({ limit: 100 })

  return (
    <NotificationsView
      initialNotifications={res.ok ? res.notifications : []}
      initialUnreadCount={res.ok ? res.unreadCount : 0}
    />
  )
}
