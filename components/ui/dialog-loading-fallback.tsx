"use client"

import * as React from "react"
import { SeijunSpinner } from "@/components/ui/seijun-spinner"

export const DIALOG_LOADING_DISMISS_EVENT = "seijun:dismiss-dialog-loading"

interface DialogLoadingFallbackProps {
  onDismiss?: () => void
}

/**
 * Zero-layout-shift loading fallback for dynamically imported modal dialogs.
 * Supports immediate dismissal via Escape key or backdrop click so users are
 * never trapped while a dialog chunk downloads on first open.
 */
export function DialogLoadingFallback({ onDismiss }: DialogLoadingFallbackProps = {}) {
  const triggerDismiss = React.useCallback(() => {
    onDismiss?.()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(DIALOG_LOADING_DISMISS_EVENT))
    }
  }, [onDismiss])

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        triggerDismiss()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [triggerDismiss])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loading dialog"
      tabIndex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          triggerDismiss()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/15 backdrop-blur-[1px]"
    >
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-card/95 border border-border/70 px-5 py-4 shadow-lg">
        <SeijunSpinner size="md" />
        <button
          type="button"
          onClick={triggerDismiss}
          className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
