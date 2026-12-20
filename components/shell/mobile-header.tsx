"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, usePathname } from "next/navigation"
import { Flame, User, UserPlus } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover"
import { ThemeToggle } from "@/components/theme/theme-toggle"
import { Avatar } from "@/components/ui/avatar"
import { useUserProfile } from "@/lib/hooks/use-user-profile"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { AddPartnerModal } from "@/components/partner/add-partner-modal"

export function MobileHeader() {
  const [addPartnerOpen, setAddPartnerOpen] = React.useState(false)
  const router = useRouter()
  const pathname = usePathname()
  const { avatarUrl, displayName } = useUserProfile()
  const handleInvitationSent = React.useCallback(() => {
    router.refresh()
  }, [router])

  return (
    <header className="sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] w-full items-center justify-between bg-background/90 px-4 backdrop-blur-md sm:hidden">
      {/* Top Left: Streaks Pill (Replaces Seijun Name) */}
      <Popover>
        <PopoverTrigger
          aria-label="Daily Streaks"
          className="flex items-center gap-1.5 rounded-full bg-secondary/80 dark:bg-card/90 border border-border/70 px-3.5 py-1.5 shadow-xs select-none hover:bg-secondary transition-all active:scale-95 focus:outline-none"
        >
          <Flame className="size-4 text-primary fill-primary/30 stroke-[2.2]" />
          <span className="text-xs sm:text-sm font-semibold tracking-tight text-foreground">
            Streaks
          </span>
        </PopoverTrigger>
        <PopoverContent align="start" side="bottom" className="w-72 p-4 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Flame className="size-4.5 fill-primary/30" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-foreground">Daily Logging Streak</h4>
              <p className="text-[11px] text-muted-foreground">Keep tracking your cycle daily</p>
            </div>
          </div>

          {/* Milestone Progress */}
          <div className="rounded-xl border border-border/60 bg-muted/30 p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-foreground">7-Day Consistency Target</span>
              <span className="text-primary font-semibold">Active</span>
            </div>
            {/* 7-day tracker circles */}
            <div className="flex items-center justify-between px-1">
              {["M", "T", "W", "T", "F", "S", "S"].map((day, idx) => (
                <div key={idx} className="flex flex-col items-center gap-1">
                  <div className={cn(
                    "size-5 rounded-full flex items-center justify-center text-[10px] font-medium border",
                    idx < 5 
                      ? "bg-primary text-primary-foreground border-primary" 
                      : "bg-muted text-muted-foreground border-border/70"
                  )}>
                    {idx < 5 ? "✓" : ""}
                  </div>
                  <span className="text-[9px] text-muted-foreground">{day}</span>
                </div>
              ))}
            </div>
          </div>

          <Link
            href="/cycles"
            className="flex items-center justify-between w-full pt-1 text-xs font-medium text-primary hover:underline"
          >
            <span>View cycle history timeline</span>
            <span>→</span>
          </Link>
        </PopoverContent>
      </Popover>

      {/* Top Right: Theme Toggle, Notification Bell, Profile, Quick Add Partner */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Quick Theme Toggle */}
        <ThemeToggle />

        {/* 1. Dynamic In-App Notification Center */}
        <NotificationBell />

        {/* 2. Profile Avatar Link */}
        <Link
          href="/settings/profile"
          aria-label="User Profile Details"
          title="User Profile"
          className={cn(
            "size-9 rounded-2xl border flex items-center justify-center text-primary transition-all active:scale-95 shadow-xs overflow-hidden",
            pathname === "/settings/profile"
              ? "bg-lavender text-lavender-foreground border-lavender-border ring-2 ring-primary/40 shadow-xs"
              : "bg-secondary/70 hover:bg-secondary border-border/50"
          )}
        >
          {avatarUrl ? (
            <Avatar
              src={avatarUrl}
              alt={displayName || "Profile"}
              fallbackInitials={displayName}
              size="sm"
              className="size-7 border-0 shadow-none bg-transparent"
            />
          ) : (
            <User className="size-4.5 stroke-[2.2]" />
          )}
        </Link>

        {/* 3. Quick Add Partner / Friend Button */}
        <button
          type="button"
          onClick={() => setAddPartnerOpen(true)}
          aria-label="Add Partner or Friend"
          title="Add Partner or Friend"
          className="size-9 rounded-2xl bg-secondary/70 hover:bg-secondary border border-border/50 flex items-center justify-center text-primary transition-all active:scale-95 shadow-xs"
        >
          <UserPlus className="size-4.5 stroke-[2.2]" />
        </button>
      </div>

      {/* Quick Add Partner Dialog */}
      <AddPartnerModal
        open={addPartnerOpen}
        onOpenChange={setAddPartnerOpen}
        onInvitationSent={handleInvitationSent}
      />
    </header>
  )
}

