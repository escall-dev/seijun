import { getAuthenticatedUser } from "@/lib/supabase/server"
import { getServerUserProfile } from "@/lib/server/profile"
import { redirect } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { SettingsMenu } from "@/components/settings/settings-menu"
import type { ProfileSettingsData } from "@/components/settings/settings-form"
import { getNotificationPreferences } from "@/lib/server/notification-preferences"
import { Sliders } from "lucide-react"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Settings",
  description: "Manage your profile, cycle preferences, notifications, and account settings.",
}

export default async function SettingsPage() {
  const user = await getAuthenticatedUser()

  if (!user) {
    redirect("/login")
  }

  // Concurrently fetch profile settings and notification preferences
  const [profile, initialPreferences] = await Promise.all([
    getServerUserProfile(user.id),
    getNotificationPreferences(user.id),
  ])

  // Onboarding guard: incomplete users must complete onboarding first
  if (profile && profile.onboarding_completed === false) {
    redirect("/onboarding")
  }

  const rawAvatar = profile?.avatar_url || user.user_metadata?.avatar_url || null
  const avatarUrl = rawAvatar && !rawAvatar.startsWith("preset:") ? rawAvatar : null

  const profileData: ProfileSettingsData = {
    displayName: profile?.display_name || user.user_metadata?.display_name || "",
    username: profile?.username || null,
    avatarUrl,
    sex: profile?.sex || (user.user_metadata?.sex as "male" | "female" | "prefer_not_to_say") || null,
    usageRole: profile?.usage_role || null,
    typicalCycleLength: profile?.typical_cycle_length ?? 28,
    lastPeriodStart: profile?.last_period_start || "",
    email: user.email || "",
    createdAt: profile?.created_at || user.created_at || "",
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="space-y-1 max-w-2xl mx-auto px-1">
        <div className="flex items-center gap-2">
          <Badge variant="lavender" className="gap-1.5 font-normal text-xs px-2.5 py-0.5">
            <Sliders className="size-3 text-primary" />
            Preferences & Architecture
          </Badge>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Manage your account profile, cycle calculations, reminders, appearance, and privacy.
        </p>
      </div>

      {/* Categorized Settings with Sectioned List Navigation */}
      <SettingsMenu profileData={profileData} preferences={initialPreferences} />
    </div>
  )
}

