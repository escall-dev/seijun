"use client"

import * as React from "react"
import { useRouter as useNextRouter } from "next/navigation"
import { useNavigationLoading } from "./navigation-loading-context"

function shouldTriggerNavigationLoading(href: string): boolean {
  if (typeof window === "undefined") return false
  if (
    !href ||
    href.startsWith("#") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:") ||
    href.startsWith("javascript:")
  ) {
    return false
  }
  try {
    const parsed = new URL(href, window.location.href)
    if (parsed.origin !== window.location.origin) {
      return false
    }
    return !(
      parsed.pathname === window.location.pathname &&
      parsed.search === window.location.search
    )
  } catch {
    return false
  }
}

/**
 * Enhanced useRouter hook that automatically triggers navigation loading feedback
 * for programmatic transitions (push, replace) if the destination takes longer than 100ms.
 */
export function useAppRouter() {
  const router = useNextRouter()
  const { startLoading } = useNavigationLoading()

  return React.useMemo(
    () => ({
      ...router,
      push: (href: string, options?: Parameters<typeof router.push>[1]) => {
        if (shouldTriggerNavigationLoading(href)) {
          startLoading(href)
        }
        return router.push(href, options)
      },
      replace: (href: string, options?: Parameters<typeof router.replace>[1]) => {
        if (shouldTriggerNavigationLoading(href)) {
          startLoading(href)
        }
        return router.replace(href, options)
      },
    }),
    [router, startLoading]
  )
}
