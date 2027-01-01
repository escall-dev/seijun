import { createClient, getAuthenticatedUser } from "@/lib/supabase/server"
import { getServerUserProfile } from "@/lib/server/profile"
import { getPartnerConnectionState, getSharingPreferences } from "@/lib/partner/service"
import { redirect } from "next/navigation"
import { PartnerSettingsView } from "@/components/partner/partner-settings-view"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Partner Settings | Seijun",
  description: "Manage partner connection, invitations, and sharing preferences.",
}

export default async function PartnerSettingsPage() {
  const user = await getAuthenticatedUser()

  if (!user) {
    redirect("/login?redirect=/settings/partner")
  }

  const supabase = await createClient()

  const [profile, connectionRes] = await Promise.all([
    getServerUserProfile(user.id),
    getPartnerConnectionState(supabase, user.id),
  ])

  if (profile && profile.onboarding_completed === false) {
    redirect("/onboarding")
  }

  const initialState = connectionRes.ok ? connectionRes.data : undefined
  let initialSharingPreferences = undefined

  if (
    initialState?.status === "active" &&
    initialState.relationship?.role === "owner" &&
    initialState.relationship.id
  ) {
    const prefsRes = await getSharingPreferences(supabase, user.id, initialState.relationship.id)
    if (prefsRes.ok && prefsRes.data) {
      initialSharingPreferences = prefsRes.data
    }
  }

  return (
    <PartnerSettingsView
      initialState={initialState}
      initialSharingPreferences={initialSharingPreferences}
    />
  )
}
