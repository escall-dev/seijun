import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export function NotificationsSkeleton() {
  return (
    <div className="space-y-6 pb-12 max-w-3xl mx-auto animate-pulse">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-28 rounded-full" />
          <Skeleton className="h-8 w-52 rounded-xl" />
          <Skeleton className="h-4 w-72 rounded-md" />
        </div>
        <Skeleton className="h-8 w-40 rounded-xl" />
      </div>

      {/* Main Card Skeleton */}
      <Card className="border-border/80 shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-8 w-40 rounded-lg" />
            <Skeleton className="h-4 w-28 rounded-md" />
          </div>
        </CardHeader>

        <CardContent className="p-0 divide-y divide-border/50">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-start justify-between gap-3 p-4">
              <div className="flex items-start gap-3.5 flex-1">
                <Skeleton className="size-9 rounded-xl shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-4 w-40 rounded-md" />
                    <Skeleton className="h-4 w-24 rounded-full" />
                  </div>
                  <Skeleton className="h-3.5 w-full max-w-md rounded-md" />
                  <Skeleton className="h-3 w-32 rounded-md" />
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Skeleton className="size-8 rounded-lg" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
