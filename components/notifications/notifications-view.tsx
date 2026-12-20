"use client"

import * as React from "react"
import Link from "next/link"
import { useAppRouter } from "@/components/navigation/use-app-router"
import {
  Bell,
  CalendarHeart,
  Sparkles,
  Clock,
  CheckCheck,
  Check,
  Trash2,
  Sliders,
  ExternalLink,
  Inbox,
  UserPlus,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { useNotifications } from "@/components/notifications/realtime-notification-provider"
import type { NotificationEventRow } from "@/app/actions/notifications"

const TYPE_ICONS: Record<string, React.ElementType> = {
  period_upcoming: CalendarHeart,
  period_expected: CalendarHeart,
  fertile_window: Sparkles,
  ovulation: Sparkles,
  cycle_transition: Clock,
  missed_period: CalendarHeart,
  partner_invitation: UserPlus,
}

const TYPE_LABELS: Record<string, string> = {
  period_upcoming: "Upcoming Period",
  period_expected: "Expected Period",
  fertile_window: "Fertile Window",
  ovulation: "Ovulation Day",
  cycle_transition: "Cycle Transition",
  missed_period: "Late Period Check-in",
  partner_invitation: "Partner Request",
}

function formatDate(isoStr: string): string {
  try {
    const d = new Date(isoStr)
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  } catch {
    return isoStr
  }
}

interface NotificationsViewProps {
  initialNotifications: NotificationEventRow[]
  initialUnreadCount: number
}

export function NotificationsView({
  initialNotifications,
  initialUnreadCount,
}: NotificationsViewProps) {
  const router = useAppRouter()
  const {
    notifications: sharedNotifications,
    lastMarkedAllReadAt: sharedMarkedAllReadAt,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    syncFromServer,
  } = useNotifications()

  const [filter, setFilter] = React.useState<"all" | "unread">("all")
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [markingAll, setMarkingAll] = React.useState(false)
  const [deletedIds, setDeletedIds] = React.useState<Set<string>>(() => new Set())
  const [readOverrides, setReadOverrides] = React.useState<Map<string, string>>(() => new Map())
  const [allMarkedReadAt, setAllMarkedReadAt] = React.useState<string | null>(null)

  // Seed shared shell notification state from SSR data without extra fetch
  React.useEffect(() => {
    syncFromServer(initialNotifications.slice(0, 20), initialUnreadCount)
  }, [initialNotifications, initialUnreadCount, syncFromServer])

  const effectiveMarkedAllReadAt = React.useMemo(() => {
    if (!allMarkedReadAt) return sharedMarkedAllReadAt
    if (!sharedMarkedAllReadAt) return allMarkedReadAt
    return Date.parse(allMarkedReadAt) >= Date.parse(sharedMarkedAllReadAt)
      ? allMarkedReadAt
      : sharedMarkedAllReadAt
  }, [allMarkedReadAt, sharedMarkedAllReadAt])

  // Derive merged notification list from SSR data + shared realtime context updates
  const notifications = React.useMemo(() => {
    const sharedById = new Map(sharedNotifications.map((item) => [item.id, item]))
    const baseIds = new Set(initialNotifications.map((item) => item.id))
    const newlyAdded = sharedNotifications.filter((item) => !baseIds.has(item.id))
    const markedAllMs = effectiveMarkedAllReadAt ? Date.parse(effectiveMarkedAllReadAt) : NaN

    return [...newlyAdded, ...initialNotifications]
      .filter((item) => !deletedIds.has(item.id))
      .map((item) => {
        const synced = sharedById.get(item.id) ?? item
        const createdMs = Date.parse(synced.created_at)
        const markedByBulkRead =
          !Number.isNaN(markedAllMs) && !Number.isNaN(createdMs) && createdMs <= markedAllMs
            ? effectiveMarkedAllReadAt
            : null
        const readAt = synced.read_at || readOverrides.get(item.id) || markedByBulkRead || null
        return readAt !== synced.read_at ? { ...synced, read_at: readAt } : synced
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [initialNotifications, sharedNotifications, deletedIds, readOverrides, effectiveMarkedAllReadAt])

  const unreadCount = React.useMemo(() => {
    return notifications.reduce((acc, item) => acc + (item.read_at ? 0 : 1), 0)
  }, [notifications])

  const filteredItems = React.useMemo(() => {
    if (filter === "unread") {
      return notifications.filter((n) => !n.read_at)
    }
    return notifications
  }, [notifications, filter])

  const handleItemClick = async (item: NotificationEventRow) => {
    if (!item.read_at) {
      const nowIso = new Date().toISOString()
      setReadOverrides((prev) => new Map(prev).set(item.id, nowIso))
      void markAsRead(item.id)
    }

    if (item.url) {
      router.push(item.url)
    }
  }

  const handleMarkAsRead = async (e: React.MouseEvent, item: NotificationEventRow) => {
    e.stopPropagation()
    setBusyId(item.id)
    const nowIso = new Date().toISOString()
    setReadOverrides((prev) => new Map(prev).set(item.id, nowIso))
    try {
      await markAsRead(item.id)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    setBusyId(id)
    setDeletedIds((prev) => new Set(prev).add(id))
    try {
      await deleteNotification(id)
    } finally {
      setBusyId(null)
    }
  }

  const handleMarkAllRead = async () => {
    setMarkingAll(true)
    setAllMarkedReadAt(new Date().toISOString())
    try {
      await markAllAsRead()
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <div className="space-y-6 pb-12 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="lavender" className="gap-1.5 font-normal text-xs px-2.5 py-0.5">
              <Bell className="size-3 text-primary" />
              Notifications
            </Badge>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="text-xs bg-primary/10 text-primary">
                {unreadCount} unread
              </Badge>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
            Notification Center
          </h1>
          <p className="text-sm text-muted-foreground">
            Review past cycle alerts, predictions, and personal reminders.
          </p>
        </div>

        {/* Quick Settings Link */}
        <Link
          href="/settings/notifications"
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-border/60 bg-secondary/60 hover:bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-all shadow-xs"
        >
          <Sliders className="size-3.5 text-muted-foreground" />
          <span>Notification Settings</span>
        </Link>
      </div>

      {/* Main Card with Filter Tabs & List */}
      <Card className="border-border/80 shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1.5 rounded-lg bg-secondary/80 p-1 border border-border/50 self-start">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-all ${
                  filter === "all"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("unread")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-all ${
                  filter === "unread"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>

            {/* Mark all as read action */}
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll}
                className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline self-end sm:self-auto disabled:opacity-50"
              >
                <CheckCheck className="size-3.5" />
                <span>Mark all as read</span>
              </button>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0 divide-y divide-border/50">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-secondary/80 text-muted-foreground mb-3">
                <Inbox className="size-6 stroke-[1.8]" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">
                {filter === "unread" ? "No unread notifications" : "No notifications yet"}
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mt-1 leading-relaxed">
                {filter === "unread"
                  ? "You have caught up with all your cycle reminders."
                  : "Upcoming cycle reminders will appear here when scheduled."}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const Icon = TYPE_ICONS[item.type] || Bell
              const typeLabel = TYPE_LABELS[item.type] || "Cycle Reminder"
              const isUnread = !item.read_at

              return (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`group flex items-start justify-between gap-3 p-4 transition-colors cursor-pointer select-none hover:bg-secondary/40 ${
                    isUnread ? "bg-primary/[0.02]" : ""
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl border mt-0.5 ${
                        isUnread
                          ? "bg-primary/10 text-primary border-primary/20 shadow-xs"
                          : "bg-secondary text-muted-foreground border-border/60"
                      }`}
                    >
                      <Icon className="size-4.5" />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-semibold text-foreground">
                          {item.title}
                        </h4>
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 font-normal border-border/60 text-muted-foreground"
                        >
                          {typeLabel}
                        </Badge>
                        {isUnread && (
                          <span className="size-1.5 rounded-full bg-primary" />
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {item.body}
                      </p>

                      <div className="flex items-center gap-2 pt-0.5 text-[11px] text-muted-foreground/80">
                        <span>{formatDate(item.created_at)}</span>
                        {item.url && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-0.5 text-primary group-hover:underline">
                              <span>Open</span>
                              <ExternalLink className="size-2.5" />
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0 self-center">
                    {isUnread && (
                      <button
                        type="button"
                        aria-label="Mark as read"
                        title="Mark as read"
                        onClick={(e) => handleMarkAsRead(e, item)}
                        disabled={busyId === item.id}
                        className="size-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                      >
                        <Check className="size-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label="Delete notification"
                      title="Delete notification"
                      onClick={(e) => handleDelete(e, item.id)}
                      disabled={busyId === item.id}
                      className="size-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>
    </div>
  )
}
