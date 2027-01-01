"use client"

import { SeijunSpinner } from "@/components/ui/seijun-spinner"

/**
 * Zero-layout-shift loading fallback for dynamically imported modal dialogs.
 * Renders as a fixed overlay so first-open clicks show immediate visual feedback
 * without shifting underlying page content.
 */
export function DialogLoadingFallback() {
  return (
    <div
      role="status"
      aria-label="Loading dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/15 backdrop-blur-[1px]"
    >
      <div className="flex items-center justify-center rounded-2xl bg-card/95 border border-border/70 p-4 shadow-lg">
        <SeijunSpinner size="md" />
      </div>
    </div>
  )
}
