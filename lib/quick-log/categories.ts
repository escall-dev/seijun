export type QuickLogCategoryId = "period" | "symptoms" | "mood" | "notes"

export interface QuickLogCategoryConfig {
  id: QuickLogCategoryId
  label: string
  partnerLabel?: string
  description: string
  partnerDescription?: string
  accent: "primary" | "lavender" | "amber" | "rose"
  availableInOwn: boolean
  requiresPartnerPermission?: "canManagePeriod" | "canManageDailyNotes"
}

export interface QuickLogPermissionInput {
  isPartnerContext: boolean
  usageRole: "cycle_tracker" | "supporter" | "both" | null | undefined
  permissions: {
    canManagePeriod: boolean
    canManageDailyNotes: boolean
  }
}

/**
 * Extensible Quick Log category registry.
 * Adding a new category requires registering an entry here and mapping its
 * lazy-loaded dialog in QuickLogProvider — no shell or navigation rewrite needed.
 *
 * Mood maps strictly to the existing supported "Mood changes" option in
 * SYMPTOM_OPTIONS (public.symptoms) — zero unapproved taxonomy or schema changes.
 */
export const MOOD_SYMPTOM_PRESET = "Mood changes" as const

export const QUICK_LOG_CATEGORIES: readonly QuickLogCategoryConfig[] = [
  {
    id: "period",
    label: "Period",
    partnerLabel: "Manage Period",
    description: "Record start & end dates",
    partnerDescription: "Record or update partner period dates",
    accent: "rose",
    availableInOwn: true,
    requiresPartnerPermission: "canManagePeriod",
  },
  {
    id: "symptoms",
    label: "Symptoms",
    description: "Track physical & cycle symptoms",
    accent: "primary",
    availableInOwn: true,
  },
  {
    id: "mood",
    label: "Mood",
    description: "Log mood changes & intensity",
    accent: "amber",
    availableInOwn: true,
  },
  {
    id: "notes",
    label: "Daily Note",
    partnerLabel: "Partner Note",
    description: "Write a personal reflection",
    partnerDescription: "Send a daily note to your partner",
    accent: "lavender",
    availableInOwn: true,
    requiresPartnerPermission: "canManageDailyNotes",
  },
] as const

/**
 * Resolves the authorized Quick Log categories for the active cycle context.
 * Strictly enforces Own vs. Partner permissions:
 * - Own Context: available only for non-supporter roles (cycle_tracker / both).
 * - Partner Context: exposes only categories backed by active co-management permissions.
 */
export function getAvailableQuickLogCategories(
  input: QuickLogPermissionInput
): QuickLogCategoryConfig[] {
  const { isPartnerContext, usageRole, permissions } = input

  if (isPartnerContext) {
    return QUICK_LOG_CATEGORIES.filter((cat) => {
      if (!cat.requiresPartnerPermission) return false
      return Boolean(permissions[cat.requiresPartnerPermission])
    })
  }

  if (usageRole === "supporter") {
    return []
  }

  return QUICK_LOG_CATEGORIES.filter((cat) => cat.availableInOwn)
}

export function canUseQuickLog(input: QuickLogPermissionInput): boolean {
  return getAvailableQuickLogCategories(input).length > 0
}

/**
 * Deterministic signature representing the active Quick Log authorization context.
 * When this signature changes (e.g. Own <-> Partner switch, partner change, or
 * permission revocation), any open Quick Log launcher or category dialog must close.
 */
export function getQuickLogContextSignature(
  input: QuickLogPermissionInput & { partnerUserId?: string | null }
): string {
  return [
    input.isPartnerContext ? "partner" : "own",
    input.usageRole ?? "none",
    input.partnerUserId ?? "none",
    input.permissions.canManagePeriod ? "1" : "0",
    input.permissions.canManageDailyNotes ? "1" : "0",
  ].join(":")
}
