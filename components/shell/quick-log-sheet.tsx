"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { DatePicker } from "@/components/ui/date-picker"
import { Label } from "@/components/ui/label"
import { getTodayDateString } from "@/lib/calculations/cycle-calculations"
import type { QuickLogCategoryConfig, QuickLogCategoryId } from "@/lib/quick-log/categories"
import {
  Droplets,
  Activity,
  Smile,
  BookOpen,
  ChevronRight,
  Sparkles,
  HeartHandshake,
} from "lucide-react"
import { cn } from "@/lib/utils"

interface QuickLogSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: QuickLogCategoryConfig[]
  selectedDate: string
  onDateChange: (date: string) => void
  isPartnerContext: boolean
  partnerDisplayName?: string
  onSelectCategory: (categoryId: QuickLogCategoryId) => void
}

const CATEGORY_ICONS: Record<QuickLogCategoryId, React.ElementType> = {
  period: Droplets,
  symptoms: Activity,
  mood: Smile,
  notes: BookOpen,
}

const ACCENT_STYLES: Record<QuickLogCategoryConfig["accent"], string> = {
  rose: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
  primary: "bg-primary/10 text-primary border-primary/25",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
  lavender: "bg-lavender text-primary border-lavender-border/70",
}

export function QuickLogSheet({
  open,
  onOpenChange,
  categories,
  selectedDate,
  onDateChange,
  isPartnerContext,
  partnerDisplayName = "Partner",
  onSelectCategory,
}: QuickLogSheetProps) {
  const todayStr = React.useMemo(() => getTodayDateString(), [])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-5 sm:p-6 sm:max-w-md sm:rounded-3xl max-sm:fixed max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:right-0 max-sm:translate-x-0 max-sm:translate-y-0 max-sm:max-w-none max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Mobile drag handle indicator */}
        <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />

        <DialogHeader className="space-y-1.5 text-left">
          <div className="flex items-center gap-2">
            <Badge
              variant={isPartnerContext ? "outline" : "lavender"}
              className={cn(
                "gap-1 text-[11px] font-medium",
                isPartnerContext && "border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/5"
              )}
            >
              {isPartnerContext ? (
                <>
                  <HeartHandshake className="size-3" />
                  <span>{partnerDisplayName}&apos;s Cycle</span>
                </>
              ) : (
                <>
                  <Sparkles className="size-3" />
                  <span>Quick Log</span>
                </>
              )}
            </Badge>
          </div>
          <DialogTitle className="text-lg font-semibold tracking-tight">
            {isPartnerContext ? `Log for ${partnerDisplayName}` : "What would you like to log?"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {isPartnerContext
              ? "Choose an authorized co-management entry below."
              : "Pick a category and date to record an entry quickly."}
          </DialogDescription>
        </DialogHeader>

        {/* Context-aware date selector */}
        <div className="space-y-1.5 pt-1">
          <Label htmlFor="quickLogDate" className="text-xs font-medium text-muted-foreground">
            Date
          </Label>
          <DatePicker
            id="quickLogDate"
            value={selectedDate}
            onChange={(nextDate) => onDateChange(nextDate || todayStr)}
            maxDate={todayStr}
            placeholder="Select date"
          />
        </div>

        {/* Category list */}
        <div
          role="group"
          aria-label="Quick Log categories"
          className="grid grid-cols-1 gap-2.5 pt-1"
        >
          {categories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id]
            const label = isPartnerContext && cat.partnerLabel ? cat.partnerLabel : cat.label
            const description =
              isPartnerContext && cat.partnerDescription ? cat.partnerDescription : cat.description

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className="group flex min-h-[58px] w-full items-center justify-between gap-3 rounded-2xl border border-border/80 dark:border-border/60 bg-card px-3.5 py-3 text-left transition-all hover:border-primary/40 hover:bg-lavender/30 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                      ACCENT_STYLES[cat.accent]
                    )}
                  >
                    <Icon className="size-4.5" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground leading-tight">
                      {label}
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      {description}
                    </span>
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-primary transition-all" />
              </button>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
