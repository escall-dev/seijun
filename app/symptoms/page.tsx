import { createClient, getAuthenticatedUser } from "@/lib/supabase/server"
import { getServerUserProfile } from "@/lib/server/profile"
import { redirect } from "next/navigation"
import { getSymptomsForUser } from "@/app/actions/symptoms"
import { SymptomHistory } from "@/components/symptoms/symptom-history"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Symptoms",
  description: "Record and review your personal symptom observations.",
}

export default async function SymptomsPage() {
  const user = await getAuthenticatedUser()

  if (!user) redirect("/login")

  const supabase = await createClient()

  const [profile, symptoms] = await Promise.all([
    getServerUserProfile(user.id),
    getSymptomsForUser(user.id, supabase),
  ])

  if (profile && profile.onboarding_completed === false) redirect("/onboarding")

  return (
    <div className="pb-8 max-w-4xl mx-auto">
      <SymptomHistory symptoms={symptoms} />
    </div>
  )
}
