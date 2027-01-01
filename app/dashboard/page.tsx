import { createClient, getAuthenticatedUser } from "@/lib/supabase/server"
import { getServerUserProfile } from "@/lib/server/profile"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { getCyclesForUser } from "@/app/actions/cycles"
import { getSymptomsByDateForUser } from "@/app/actions/symptoms"
import { Suspense } from "react"
import { CompactCalendar } from "@/components/dashboard/compact-calendar"
import {
  getCurrentCycle,
  getCurrentCycleStatus,
  getLatestPeriod,
  calculateAverageCycleLength,
  calculateEstimatedNextPeriod,
  getTodayDateString,
} from "@/lib/calculations/cycle-calculations"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { SupporterBanner } from "@/components/dashboard/supporter-banner"
import { CurrentCycleCard } from "@/components/dashboard/current-cycle-card"
import { PeriodInsights } from "@/components/dashboard/period-insights"
import { DashboardQuickActions } from "@/components/dashboard/dashboard-quick-actions"
import { TodaySymptomsCard } from "@/components/dashboard/today-symptoms-card"
import { HomeNotesCard } from "@/components/dashboard/home-notes-card"
import { Skeleton } from "@/components/ui/skeleton"
import { NotificationPermissionPrompt } from "@/components/notifications/notification-permission-prompt"
import { resolveServerCycleContext } from "@/lib/cycle-context/server"
import { CycleContextSwitcher } from "@/components/cycle-context/cycle-context-switcher"
import { PartnerDashboardView } from "@/components/partner/partner-dashboard-view"
import { getPartnerDashboardFullAction } from "@/app/actions/partner-shared"
import { RelationshipContextCard } from "@/components/partner/relationship-context-card"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Dashboard",
  description: "Your personal cycle overview and insights.",
}

export default async function DashboardPage() {
  const user = await getAuthenticatedUser()

  if (!user) {
    redirect("/login")
  }

  const supabase = await createClient()
  const todayStr = getTodayDateString()

  // 1 & 2. Resolve authoritative cycle context and user profile (both memoized per request)
  const [cycleContext, profile] = await Promise.all([
    resolveServerCycleContext(supabase, user.id),
    getServerUserProfile(user.id),
  ])

  if (profile && profile.onboarding_completed === false) {
    redirect("/onboarding")
  }

  const displayName = profile?.display_name || user.user_metadata?.display_name || "Friend"

  // Opportunistic evaluation of pending due reminders in the background
  after(async () => {
    try {
      const { processPendingNotificationEvents } = await import("@/lib/reminders/processor")
      await processPendingNotificationEvents({ userId: user.id })
    } catch { /* Non-blocking */ }
  })

  // ─── PARTNER CYCLE CONTEXT (Supporter Mode or Both-Role Partner Context) ───────
  if (cycleContext.isPartnerContext) {
    if (cycleContext.partnerInfo.hasActivePartner) {
      // Naturally present the connected Partner's cycle experience
      const initialData = await getPartnerDashboardFullAction()
      return <PartnerDashboardView isPrimaryDashboard={true} initialData={initialData} />
    }

    // Supporter account without active partner connection yet:
    // Present dedicated supporter connection setup instead of inappropriate personal cycle cards
    return (
      <div className="space-y-6 pb-8 max-w-4xl mx-auto">
        <DashboardHeader displayName={displayName} />
        <NotificationPermissionPrompt usageRole={profile?.usage_role} />
        <SupporterBanner hasActivePartner={false} />
      </div>
    )
  }

  // ─── OWN CYCLE CONTEXT (Cycle Tracker or Both-Role Own Context) ────────────────
  const typicalCycleLength = profile?.typical_cycle_length ?? 28
  const onboardingStartDate = profile?.last_period_start ?? null

  return (
    <div className="space-y-6 pb-8 max-w-4xl mx-auto">
      {/* Context Switcher for users with dual roles */}
      {cycleContext.canSwitchContext && <CycleContextSwitcher />}

      {/* Personalized Greeting Header */}
      <DashboardHeader
        displayName={displayName}
        partnerDisplayName={cycleContext.partnerInfo.displayName}
        hasActivePartner={cycleContext.partnerInfo.hasActivePartner}
      />

      {/* Explanatory Notification Permission Prompt */}
      <NotificationPermissionPrompt usageRole={profile?.usage_role} />

      {/* ─── MY SPACE (Personal Cycle Tracking & Private Journal) ─── */}
      {cycleContext.partnerInfo.hasActivePartner && (
        <div className="flex items-center justify-between pt-1 px-1 select-none">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              My Space
            </h2>
            <span className="text-[10px] text-muted-foreground/80 bg-secondary/60 px-2 py-0.5 rounded-full border border-border/50">
              Personal tracking
            </span>
          </div>
          <span className="text-[11px] text-muted-foreground/80 hidden sm:inline">
            Personal cycle logs &amp; journal
          </span>
        </div>
      )}

      {/* Streamed Cycle Summary & Compact Calendar */}
      <Suspense fallback={<DashboardHeroCycleFallback />}>
        <DashboardHeroCycleSection
          userId={user.id}
          todayStr={todayStr}
          typicalCycleLength={typicalCycleLength}
          onboardingStartDate={onboardingStartDate}
        />
      </Suspense>

      {/* Quick Actions (Log Period dialog, Calendar, Cycles) — immediate */}
      <DashboardQuickActions />

      {/* Dedicated Daily Notes Entry — immediate */}
      <HomeNotesCard
        todayStr={todayStr}
        hasActivePartner={cycleContext.partnerInfo.hasActivePartner}
        partnerDisplayName={cycleContext.partnerInfo.displayName}
      />

      {/* Period Insights: Last Period & Next Expected Period (reuses React.cache cycles) */}
      <Suspense fallback={<DashboardPeriodInsightsFallback />}>
        <DashboardPeriodInsightsSection
          userId={user.id}
          todayStr={todayStr}
          typicalCycleLength={typicalCycleLength}
          onboardingStartDate={onboardingStartDate}
        />
      </Suspense>

      {/* Daily Observations: Today's Symptoms */}
      <Suspense fallback={<Skeleton className="h-40 rounded-2xl" />}>
        <DailySymptoms userId={user.id} todayStr={todayStr} />
      </Suspense>

      {/* Our Space Relationship Context Card when connected with an active partner */}
      {cycleContext.partnerInfo.hasActivePartner && (
        <RelationshipContextCard
          userDisplayName={displayName}
          userAvatarUrl={profile?.avatar_url || user.user_metadata?.avatar_url || null}
          partnerDisplayName={cycleContext.partnerInfo.displayName || "Partner"}
          partnerUsername={cycleContext.partnerInfo.username}
          partnerAvatarUrl={cycleContext.partnerInfo.avatarUrl}
          relationshipRole={cycleContext.partnerInfo.isOwner ? "owner" : "supporter"}
          relationshipStartDate={cycleContext.partnerInfo.relationshipStartDate}
          affinityDisplayFormat={profile?.affinity_display_format || "detailed"}
          sharedCategoriesCount={cycleContext.permissions.enabledCategories.length}
          totalCategoriesCount={4}
          isCoManagementActive={cycleContext.permissions.managementPermissions.length > 0}
        />
      )}
    </div>
  )
}

function DashboardHeroCycleFallback() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-52 rounded-2xl" />
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  )
}

function DashboardPeriodInsightsFallback() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-32 rounded-2xl" />
    </div>
  )
}

async function DashboardHeroCycleSection({
  userId,
  todayStr,
  typicalCycleLength,
  onboardingStartDate,
}: {
  userId: string
  todayStr: string
  typicalCycleLength: number
  onboardingStartDate: string | null
}) {
  const cycles = await getCyclesForUser(userId)

  const currentCycle = getCurrentCycle(cycles, todayStr)
  const statusInfo = getCurrentCycleStatus(currentCycle, todayStr)
  const avgCycleLength = calculateAverageCycleLength(cycles)
  const expectedCycleLength = avgCycleLength || typicalCycleLength || 28
  const latestCycleStart = currentCycle?.start_date ?? onboardingStartDate
  const estimatedNextPeriod = calculateEstimatedNextPeriod({
    latestCycleStartDate: latestCycleStart,
    averageCycleLength: avgCycleLength,
    typicalCycleLength,
    referenceDateStr: todayStr,
    cycles,
  })

  return (
    <>
      <CurrentCycleCard
        currentCycle={currentCycle}
        statusInfo={statusInfo}
        expectedCycleLength={expectedCycleLength}
        expectedNoLaterThanDate={
          estimatedNextPeriod?.windowEndDate || estimatedNextPeriod?.estimatedStartDate || null
        }
      />
      <CompactCalendar cycles={cycles} todayStr={todayStr} prediction={estimatedNextPeriod} />
    </>
  )
}

async function DashboardPeriodInsightsSection({
  userId,
  todayStr,
  typicalCycleLength,
  onboardingStartDate,
}: {
  userId: string
  todayStr: string
  typicalCycleLength: number
  onboardingStartDate: string | null
}) {
  const cycles = await getCyclesForUser(userId)
  const currentCycle = getCurrentCycle(cycles, todayStr)
  const avgCycleLength = calculateAverageCycleLength(cycles)
  const latestPeriod = getLatestPeriod(cycles)
  const latestCycleStart = currentCycle?.start_date ?? onboardingStartDate
  const estimatedNextPeriod = calculateEstimatedNextPeriod({
    latestCycleStartDate: latestCycleStart,
    averageCycleLength: avgCycleLength,
    typicalCycleLength,
    referenceDateStr: todayStr,
    cycles,
  })

  return (
    <PeriodInsights
      latestPeriod={latestPeriod}
      periodCycle={cycles.find((cycle) => cycle.id === latestPeriod?.cycleId) ?? null}
      estimatedNextPeriod={estimatedNextPeriod}
      onboardingStartDate={onboardingStartDate}
    />
  )
}

async function DailySymptoms({ userId, todayStr }: { userId: string; todayStr: string }) {
  const symptoms = await getSymptomsByDateForUser(userId, todayStr)
  return <TodaySymptomsCard todaySymptoms={symptoms} todayStr={todayStr} />
}
