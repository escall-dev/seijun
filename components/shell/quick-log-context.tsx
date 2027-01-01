"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { useAppRouter } from "@/components/navigation/use-app-router"
import { useCycleContext } from "@/lib/cycle-context/cycle-context"
import { getTodayDateString } from "@/lib/calculations/cycle-calculations"
import {
  getAvailableQuickLogCategories,
  getQuickLogContextSignature,
  MOOD_SYMPTOM_PRESET,
  type QuickLogCategoryConfig,
  type QuickLogCategoryId,
} from "@/lib/quick-log/categories"
import { QuickLogSheet } from "@/components/shell/quick-log-sheet"
import {
  DIALOG_LOADING_DISMISS_EVENT,
  DialogLoadingFallback,
} from "@/components/ui/dialog-loading-fallback"

const PeriodLogDialog = dynamic(
  () => import("@/components/cycles/period-log-dialog").then((m) => m.PeriodLogDialog),
  { ssr: false, loading: () => <DialogLoadingFallback /> }
)
const ManagePeriodDialog = dynamic(
  () => import("@/components/partner/manage-period-dialog").then((m) => m.ManagePeriodDialog),
  { ssr: false, loading: () => <DialogLoadingFallback /> }
)
const SymptomLogDialog = dynamic(
  () => import("@/components/symptoms/symptom-log-dialog").then((m) => m.SymptomLogDialog),
  { ssr: false, loading: () => <DialogLoadingFallback /> }
)
const NoteEditorDialog = dynamic(
  () => import("@/components/notes/note-editor-dialog").then((m) => m.NoteEditorDialog),
  { ssr: false, loading: () => <DialogLoadingFallback /> }
)

interface QuickLogContextValue {
  openQuickLog: (category?: QuickLogCategoryId) => void
  canQuickLog: boolean
  availableCategories: QuickLogCategoryConfig[]
  isPartnerMode: boolean
  partnerDisplayName?: string
}

const QuickLogContext = React.createContext<QuickLogContextValue | null>(null)

export function QuickLogProvider({ children }: { children: React.ReactNode }) {
  const router = useAppRouter()
  const pathname = usePathname()
  const { context } = useCycleContext()
  const { isPartnerContext, permissions, partnerInfo, usageRole } = context

  const [sheetOpen, setSheetOpen] = React.useState(false)
  const [selectedDate, setSelectedDate] = React.useState<string>(() => getTodayDateString())

  // Active category dialog states + sticky mount flags (keep close animations smooth, avoid initial bundle bloat)
  const [personalPeriodOpen, setPersonalPeriodOpen] = React.useState(false)
  const [personalPeriodMounted, setPersonalPeriodMounted] = React.useState(false)

  const [partnerPeriodOpen, setPartnerPeriodOpen] = React.useState(false)
  const [partnerPeriodMounted, setPartnerPeriodMounted] = React.useState(false)

  const [symptomMode, setSymptomMode] = React.useState<"symptoms" | "mood">("symptoms")
  const [symptomOpen, setSymptomOpen] = React.useState(false)
  const [symptomMounted, setSymptomMounted] = React.useState(false)

  const [noteOpen, setNoteOpen] = React.useState(false)
  const [noteMounted, setNoteMounted] = React.useState(false)

  // Close all open Quick Log dialogs cleanly when context/permissions or route changes
  const contextSignature = getQuickLogContextSignature({
    isPartnerContext,
    usageRole,
    partnerUserId: partnerInfo.partnerUserId,
    permissions: {
      canManagePeriod: permissions.canManagePeriod,
      canManageDailyNotes: permissions.canManageDailyNotes,
    },
  })
  const [prevContextSignature, setPrevContextSignature] = React.useState(contextSignature)
  const [prevPathname, setPrevPathname] = React.useState(pathname)

  if (contextSignature !== prevContextSignature || pathname !== prevPathname) {
    setPrevContextSignature(contextSignature)
    setPrevPathname(pathname)
    if (sheetOpen) setSheetOpen(false)
    if (personalPeriodOpen) setPersonalPeriodOpen(false)
    if (partnerPeriodOpen) setPartnerPeriodOpen(false)
    if (symptomOpen) setSymptomOpen(false)
    if (noteOpen) setNoteOpen(false)
  }

  // Allow dismissing pending lazy-loaded dialogs via Escape / backdrop click in DialogLoadingFallback
  React.useEffect(() => {
    const handleDismissLoading = () => {
      setSheetOpen(false)
      setPersonalPeriodOpen(false)
      setPartnerPeriodOpen(false)
      setSymptomOpen(false)
      setNoteOpen(false)
    }
    window.addEventListener(DIALOG_LOADING_DISMISS_EVENT, handleDismissLoading)
    return () => window.removeEventListener(DIALOG_LOADING_DISMISS_EVENT, handleDismissLoading)
  }, [])

  if (personalPeriodOpen && !personalPeriodMounted) setPersonalPeriodMounted(true)
  if (partnerPeriodOpen && !partnerPeriodMounted) setPartnerPeriodMounted(true)
  if (symptomOpen && !symptomMounted) setSymptomMounted(true)
  if (noteOpen && !noteMounted) setNoteMounted(true)

  const availableCategories = React.useMemo(
    () =>
      getAvailableQuickLogCategories({
        isPartnerContext,
        usageRole,
        permissions: {
          canManagePeriod: permissions.canManagePeriod,
          canManageDailyNotes: permissions.canManageDailyNotes,
        },
      }),
    [isPartnerContext, usageRole, permissions.canManagePeriod, permissions.canManageDailyNotes]
  )

  const canQuickLog = availableCategories.length > 0

  const launchCategoryDialog = React.useCallback(
    (categoryId: QuickLogCategoryId) => {
      const allowed = availableCategories.some((cat) => cat.id === categoryId)
      if (!allowed) return

      setSheetOpen(false)
      if (categoryId === "period") {
        if (isPartnerContext) {
          setPartnerPeriodOpen(true)
        } else {
          setPersonalPeriodOpen(true)
        }
      } else if (categoryId === "symptoms") {
        setSymptomMode("symptoms")
        setSymptomOpen(true)
      } else if (categoryId === "mood") {
        setSymptomMode("mood")
        setSymptomOpen(true)
      } else if (categoryId === "notes") {
        setNoteOpen(true)
      }
    },
    [availableCategories, isPartnerContext]
  )

  const openQuickLog = React.useCallback(
    (category?: QuickLogCategoryId) => {
      if (!canQuickLog) return
      // Reset to today when opening a fresh Quick Log session
      setSelectedDate(getTodayDateString())
      if (category) {
        launchCategoryDialog(category)
      } else {
        setSheetOpen(true)
      }
    },
    [canQuickLog, launchCategoryDialog]
  )

  const handlePersonalPeriodSuccess = React.useCallback(
    (cycleId?: string) => {
      if (cycleId) {
        router.push(`/cycles/${cycleId}`)
      } else {
        router.refresh()
      }
    },
    [router]
  )

  const handleRefreshSuccess = React.useCallback(() => {
    router.refresh()
  }, [router])

  const contextValue = React.useMemo<QuickLogContextValue>(
    () => ({
      openQuickLog,
      canQuickLog,
      availableCategories,
      isPartnerMode: isPartnerContext,
      partnerDisplayName: partnerInfo.displayName || "Partner",
    }),
    [openQuickLog, canQuickLog, availableCategories, isPartnerContext, partnerInfo.displayName]
  )

  const moodSymptomsPreset = React.useMemo(
    () => (symptomMode === "mood" ? [MOOD_SYMPTOM_PRESET] : undefined),
    [symptomMode]
  )

  return (
    <QuickLogContext.Provider value={contextValue}>
      {children}

      {/* Unified Quick Log Category Launcher */}
      <QuickLogSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        categories={availableCategories}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        isPartnerContext={isPartnerContext}
        partnerDisplayName={partnerInfo.displayName || "Partner"}
        onSelectCategory={launchCategoryDialog}
      />

      {/* Personal Period Log Dialog (lazy-loaded on first selection) */}
      {personalPeriodMounted && (
        <PeriodLogDialog
          open={personalPeriodOpen}
          onOpenChange={setPersonalPeriodOpen}
          defaultStartDate={selectedDate}
          onSuccess={handlePersonalPeriodSuccess}
        />
      )}

      {/* Partner Period Co-Management Dialog (lazy-loaded on first selection) */}
      {partnerPeriodMounted && (
        <ManagePeriodDialog
          open={partnerPeriodOpen}
          onOpenChange={setPartnerPeriodOpen}
          initialStartDate={selectedDate}
          partnerDisplayName={partnerInfo.displayName || "partner"}
          onSuccess={handleRefreshSuccess}
        />
      )}

      {/* Symptoms & Mood Dialog (lazy-loaded on first selection; Mood presets "Mood changes") */}
      {symptomMounted && (
        <SymptomLogDialog
          open={symptomOpen}
          onOpenChange={setSymptomOpen}
          defaultDate={selectedDate}
          defaultSymptoms={moodSymptomsPreset}
          dialogTitle={symptomMode === "mood" ? "Log Mood" : "Log Symptom"}
          dialogDescription={
            symptomMode === "mood"
              ? "Record mood changes and intensity. This is personal to you only."
              : "Record how you are feeling. This is personal to you only."
          }
          onSuccess={handleRefreshSuccess}
        />
      )}

      {/* Daily Note Editor Dialog — Own or Partner context (lazy-loaded on first selection) */}
      {noteMounted && (
        <NoteEditorDialog
          open={noteOpen}
          onOpenChange={setNoteOpen}
          defaultDate={selectedDate}
          isPartnerContext={isPartnerContext}
          partnerDisplayName={partnerInfo.displayName || "Partner"}
          onSuccess={handleRefreshSuccess}
        />
      )}
    </QuickLogContext.Provider>
  )
}

export function useQuickLog() {
  const context = React.useContext(QuickLogContext)
  if (!context) {
    throw new Error("useQuickLog must be used within a QuickLogProvider")
  }
  return context
}
