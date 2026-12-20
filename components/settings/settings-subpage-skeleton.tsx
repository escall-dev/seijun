import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

type SettingsSubpageVariant =
  | "partner"
  | "cycle"
  | "notifications"
  | "profile"
  | "appearance"
  | "privacy"
  | "about"

interface SettingsSubpageSkeletonProps {
  variant?: SettingsSubpageVariant
}

export function SettingsSubpageSkeleton({ variant = "cycle" }: SettingsSubpageSkeletonProps) {
  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-12 animate-pulse">
      {/* Matches SettingsPageHeader */}
      <div className="space-y-3">
        <Skeleton className="h-5 w-28 rounded-md" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-24 rounded-full bg-lavender/70" />
          <Skeleton className="h-8 w-52 rounded-xl" />
          <Skeleton className="h-4 w-72 rounded-md" />
        </div>
      </div>

      {/* Primary Card */}
      <Card className="border-border/80">
        <CardHeader>
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-xl bg-lavender/70" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-5 w-40 rounded-md" />
              <Skeleton className="h-4 w-56 rounded-md" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {variant === "profile" && (
            <div className="flex items-center gap-4 pb-2">
              <Skeleton className="size-16 rounded-2xl" />
              <div className="space-y-2 flex-1">
                <Skeleton className="h-4 w-36 rounded-md" />
                <Skeleton className="h-8 w-28 rounded-xl" />
              </div>
            </div>
          )}
          <div className="space-y-2">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-36 rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        </CardContent>
      </Card>

      {/* Secondary Section */}
      {variant === "partner" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          <Card className="border-border/60 bg-secondary/20 shadow-none">
            <CardHeader className="p-4 pb-2">
              <Skeleton className="h-4 w-28 rounded-md" />
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-1.5">
              <Skeleton className="h-3 w-full rounded-md" />
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </CardContent>
          </Card>
          <Card className="border-border/60 bg-secondary/20 shadow-none">
            <CardHeader className="p-4 pb-2">
              <Skeleton className="h-4 w-28 rounded-md" />
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-1.5">
              <Skeleton className="h-3 w-full rounded-md" />
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-border/80">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-xl bg-lavender/70" />
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-5 w-44 rounded-md" />
                <Skeleton className="h-4 w-52 rounded-md" />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
