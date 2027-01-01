"use client"

import * as React from "react"
import { useAppRouter } from "@/components/navigation/use-app-router"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  getPartnerConnectionStateAction,
  cancelPartnerInvitationAction,
  acceptPartnerInvitationByIdAction,
  declinePartnerInvitationByIdAction,
  revokePartnerRelationshipAction,
} from "@/app/actions/partner"
import type { PartnerConnectionState, PartnerSharingPreferences } from "@/lib/partner/types"
import { AddPartnerModal } from "@/components/partner/add-partner-modal"
import { InvitationCancelledDialog } from "@/components/partner/invitation-cancelled-dialog"
import { PartnerSharingSettingsCard } from "@/components/partner/partner-sharing-settings-card"
import { AffinityCard } from "@/components/partner/affinity-card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Avatar } from "@/components/ui/avatar"
import {
  HeartHandshake,
  UserPlus,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  QrCode,
  Copy,
  Check,
  Shield,
  UserCheck,
  Eye,
} from "lucide-react"

interface PartnerConnectionCardProps {
  initialState?: PartnerConnectionState
  initialSharingPreferences?: PartnerSharingPreferences
  onStateChange?: (newState: PartnerConnectionState) => void
}

export function PartnerConnectionCard({
  initialState,
  initialSharingPreferences,
  onStateChange,
}: PartnerConnectionCardProps) {
  const router = useAppRouter()
  const [state, setState] = React.useState<PartnerConnectionState | null>(initialState || null)
  const [loading, setLoading] = React.useState(!initialState)
  const [actionPending, setActionPending] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)
  const [addModalOpen, setAddModalOpen] = React.useState(false)
  const [qrModalOpen, setQrModalOpen] = React.useState(false)
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)
  const [cancelledSuccessOpen, setCancelledSuccessOpen] = React.useState(false)
  const [cancelledPartnerInfo, setCancelledPartnerInfo] = React.useState<{
    username?: string | null
    displayName?: string | null
  } | null>(null)
  const [disconnectConfirmOpen, setDisconnectConfirmOpen] = React.useState(false)

  const handleDisconnectSupporter = async () => {
    if (!state?.relationship?.id) return
    setActionPending(true)
    setErrorMsg(null)
    try {
      const res = await revokePartnerRelationshipAction(state.relationship.id)
      if (res.ok) {
        setDisconnectConfirmOpen(false)
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("seijun:partner-state-changed"))
          window.dispatchEvent(new CustomEvent("seijun:notification-update"))
        }
        await fetchState()
        router.refresh()
      } else {
        setErrorMsg(res.error || "Failed to disconnect.")
      }
    } catch {
      setErrorMsg("Error disconnecting.")
    } finally {
      setActionPending(false)
    }
  }

  const fetchState = React.useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true)
      setErrorMsg(null)
      const res = await getPartnerConnectionStateAction()
      if (res.ok && res.data) {
        setState(res.data)
        if (onStateChange) onStateChange(res.data)
      } else {
        setErrorMsg(res.error || "Failed to load partner connection status.")
      }
    } catch {
      setErrorMsg("Network error loading partner connection.")
    } finally {
      if (!silent) setLoading(false)
    }
  }, [onStateChange])

  React.useEffect(() => {
    if (!initialState) {
      fetchState()
    }

    const handlePartnerChange = () => {
      void fetchState(true)
    }

    if (typeof window !== "undefined") {
      window.addEventListener("seijun:partner-state-changed", handlePartnerChange)
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("seijun:partner-state-changed", handlePartnerChange)
      }
    }
  }, [initialState, fetchState])

  const handleConfirmCancelOutgoing = async () => {
    if (!state?.outgoingInvitation?.id) return
    const partnerInfo = {
      username: state.outgoingInvitation.inviteeUsername || null,
      displayName: state.outgoingInvitation.inviteeDisplayName || null,
    }
    setActionPending(true)
    setErrorMsg(null)
    try {
      const res = await cancelPartnerInvitationAction(state.outgoingInvitation.id)
      if (res.ok) {
        setCancelConfirmOpen(false)
        setCancelledPartnerInfo(partnerInfo)
        setCancelledSuccessOpen(true)
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("seijun:partner-state-changed"))
          window.dispatchEvent(new CustomEvent("seijun:notification-update"))
        }
        await fetchState()
      } else {
        setErrorMsg(res.error || "Failed to cancel invitation.")
      }
    } catch {
      setErrorMsg("Error cancelling invitation.")
    } finally {
      setActionPending(false)
    }
  }

  const handleAcceptIncoming = async (invitationId: string) => {
    setActionPending(true)
    setErrorMsg(null)
    try {
      const res = await acceptPartnerInvitationByIdAction(invitationId)
      if (res.ok) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("seijun:partner-state-changed"))
          window.dispatchEvent(new CustomEvent("seijun:notification-update"))
        }
        await fetchState()
        router.refresh()
      } else {
        setErrorMsg(res.error || "Failed to accept partner invitation.")
      }
    } catch {
      setErrorMsg("Error accepting invitation.")
    } finally {
      setActionPending(false)
    }
  }

  const handleDeclineIncoming = async (invitationId: string) => {
    if (!confirm("Are you sure you want to decline this partner invitation?")) return
    setActionPending(true)
    setErrorMsg(null)
    try {
      const res = await declinePartnerInvitationByIdAction(invitationId)
      if (res.ok) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("seijun:partner-state-changed"))
          window.dispatchEvent(new CustomEvent("seijun:notification-update"))
        }
        await fetchState()
        router.refresh()
      } else {
        setErrorMsg(res.error || "Failed to decline invitation.")
      }
    } catch {
      setErrorMsg("Error declining invitation.")
    } finally {
      setActionPending(false)
    }
  }

  if (loading) {
    return (
      <Card className="border-border/70 shadow-xs">
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="size-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    )
  }

  const status = state?.status || "none"

  return (
    <>
      <Card className="overflow-hidden border-border/70 shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-lavender text-primary border border-lavender-border/60">
                <HeartHandshake className="size-5" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold">
                  {status === "active" ? "Connected Partner" : "Partner Connection"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {status === "active"
                    ? "Active partner synchronization"
                    : "Partner relationship management"}
                </CardDescription>
              </div>
            </div>

            {/* Status Badges */}
            {status === "active" && (
              <Badge variant="outline" className="text-xs px-2.5 py-0.5 font-medium border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
                Connected Partner
              </Badge>
            )}
            {status === "outgoing_pending" && (
              <Badge variant="lavender" className="text-xs px-2.5 py-0.5 font-normal">
                Invitation Sent
              </Badge>
            )}
            {status === "incoming_pending" && (
              <Badge variant="lavender" className="text-xs px-2.5 py-0.5 font-normal animate-pulse">
                Invitation Received
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 text-destructive text-xs">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

            {/* STATE 1: NO PARTNER CONNECTED */}
            {status === "none" && (
              <div className="space-y-4 pt-1">
                <div className="p-5 rounded-2xl bg-secondary/30 border border-border/40 text-center space-y-2">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-lavender text-primary border border-lavender-border/60">
                    <HeartHandshake className="size-6 stroke-[2.2]" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">No partner connected</p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    Keep your cycle logs private, or connect with a partner to share cycle awareness together. You have complete control over what is shared and can revoke access anytime.
                  </p>
                </div>

                <Button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="w-full h-11 rounded-xl text-xs gap-2 cursor-pointer font-semibold shadow-xs"
                >
                  <UserPlus className="size-4" />
                  <span>Add Partner</span>
                </Button>
              </div>
            )}

            {/* STATE 2: OUTGOING PENDING INVITATION */}
            {status === "outgoing_pending" && state?.outgoingInvitation && (
              <div className="space-y-4 pt-1">
                <div className="p-4 rounded-2xl bg-secondary/30 border border-border/40 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                    <Clock className="size-4 text-primary shrink-0" />
                    <span>Waiting for acceptance</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Avatar
                      src={state.outgoingInvitation.inviteeAvatarUrl}
                      alt={state.outgoingInvitation.inviteeDisplayName || "Partner"}
                      fallbackInitials={state.outgoingInvitation.inviteeDisplayName || "Partner"}
                      size="md"
                      className="size-10 ring-2 ring-background border border-primary/20"
                    />
                    <div>
                      <p className="text-xs text-muted-foreground">Invited partner:</p>
                      <p className="text-sm font-bold text-foreground">
                        {state.outgoingInvitation.inviteeDisplayName || "Partner"}
                      </p>
                      {state.outgoingInvitation.inviteeUsername && (
                        <p className="text-xs font-mono text-primary font-medium">
                          @{state.outgoingInvitation.inviteeUsername}
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Your invitation is pending. It will remain valid for 7 days.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionPending}
                    onClick={() => setCancelConfirmOpen(true)}
                    className="flex-1 h-10 rounded-xl text-xs text-destructive hover:bg-destructive/10 hover:text-destructive border-border/70 cursor-pointer"
                  >
                    {actionPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <span>Cancel Invitation</span>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* STATE 3: INCOMING PENDING INVITATION */}
            {status === "incoming_pending" && state?.incomingInvitation && (
              <div className="space-y-4 pt-1">
                <div className="p-4 rounded-2xl bg-secondary/30 border border-border/40 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-primary">
                    <UserCheck className="size-4 shrink-0" />
                    <span>Incoming Partner Invitation</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Avatar
                      src={state.incomingInvitation.inviterAvatarUrl}
                      alt={state.incomingInvitation.inviterDisplayName || "Partner"}
                      fallbackInitials={state.incomingInvitation.inviterDisplayName || "Partner"}
                      size="md"
                      className="size-10 ring-2 ring-background border border-primary/20"
                    />
                    <div>
                      <p className="text-base font-bold text-foreground">
                        {state.incomingInvitation.inviterDisplayName}
                      </p>
                      <p className="text-xs font-mono text-muted-foreground">
                        @{state.incomingInvitation.inviterUsername}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Wants to connect with you on Seijun. Accepting links your accounts in a partner relationship.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionPending}
                    onClick={() => handleDeclineIncoming(state.incomingInvitation!.id)}
                    className="h-10 rounded-xl text-xs cursor-pointer border-border/70"
                  >
                    Decline
                  </Button>
                  <Button
                    type="button"
                    disabled={actionPending}
                    onClick={() => handleAcceptIncoming(state.incomingInvitation!.id)}
                    className="h-10 rounded-xl text-xs font-semibold cursor-pointer gap-1.5"
                  >
                    {actionPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <>
                        <Check className="size-4" />
                        <span>Accept</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* STATE 4: ACTIVE RELATIONSHIP */}
            {status === "active" && state?.partner && (
              <div className="space-y-4 pt-1">
                <div className="p-4 rounded-2xl bg-secondary/30 border border-border/40 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Dual Interlinked Avatars */}
                      <div className="relative flex items-center shrink-0 py-0.5">
                        <div className="relative z-10">
                          <Avatar
                            src={state.currentUser?.avatarUrl}
                            alt={state.currentUser?.displayName || "You"}
                            fallbackInitials={state.currentUser?.displayName || "You"}
                            size="md"
                            className="size-10 ring-2 ring-background shadow-xs border border-primary/20"
                          />
                        </div>
                        <div className="absolute left-6 -bottom-1 z-20 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs ring-1 ring-background">
                          <HeartHandshake className="size-2 stroke-[2.4]" />
                        </div>
                        <div className="relative z-0 -ml-3">
                          <Avatar
                            src={state.partner.avatarUrl}
                            alt={state.partner.displayName}
                            fallbackInitials={state.partner.displayName}
                            size="md"
                            className="size-10 ring-2 ring-background shadow-xs border border-lavender-border bg-lavender/60"
                          />
                        </div>
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
                          {state.relationship?.role === "owner" ? "Your Supporter" : "Cycle Owner"}
                        </p>
                        <p className="text-sm font-bold text-foreground truncate">
                          {state.partner.displayName}
                        </p>
                        <p className="text-xs font-mono text-primary font-medium">
                          @{state.partner.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium shrink-0 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      <CheckCircle2 className="size-3" />
                      <span>Active</span>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-secondary/20 text-xs text-muted-foreground space-y-1 border border-border/30">
                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                    <Shield className="size-3.5 text-primary" />
                    <span>Privacy-First Sharing</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Your cycle insights, journal entries, and private logs remain confidential by default.
                  </p>
                </div>

                {/* Partner Dashboard Link & Disconnect — visible for supporters */}
                {state?.relationship?.role === "supporter" && (
                  <div className="space-y-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => router.push("/partner")}
                      className="w-full h-10 rounded-xl text-xs gap-2 cursor-pointer border-primary/30 text-primary hover:bg-primary/5 font-medium"
                    >
                      <Eye className="size-3.5" />
                      <span>View Partner Dashboard</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={actionPending}
                      onClick={() => setDisconnectConfirmOpen(true)}
                      className="w-full h-8 rounded-xl text-[11px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <span>Disconnect from {state.partner.displayName}</span>
                    </Button>
                  </div>
                )}
              </div>
            )}
        </CardContent>
      </Card>

      {/* Active Relationship: Affinity & Duration Section */}
      {status === "active" && state?.partner && (
        <AffinityCard
          startDate={state.relationship?.startDate}
          initialFormat={state.affinityDisplayFormat}
          partnerDisplayName={state.partner.displayName}
          partnerUsername={state.partner.username}
          relationshipStatus={status}
          canEdit={true}
          onStartDateChange={() => fetchState(true)}
          onFormatChange={() => fetchState(true)}
        />
      )}

      {/* Owner Access & Co-Management Controls */}
      {status === "active" && state?.relationship?.role === "owner" && state.relationship.id && (
        <PartnerSharingSettingsCard
          relationshipId={state.relationship.id}
          initialPreferences={initialSharingPreferences}
          partnerDisplayName={state.partner?.displayName}
          partnerUsername={state.partner?.username}
          partnerAvatarUrl={state.partner?.avatarUrl}
          onRevoked={fetchState}
        />
      )}

      {/* Add Partner Modal */}
      <AddPartnerModal
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        onInvitationSent={fetchState}
      />

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
        <DialogContent className="max-w-sm rounded-3xl p-6 overflow-hidden">
          <DialogHeader className="text-center space-y-2">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive border border-destructive/20">
              <AlertCircle className="size-6 stroke-[2.2]" />
            </div>
            <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
              Cancel Invitation?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Are you sure you want to cancel the partner invitation to{" "}
              <span className="font-semibold text-foreground font-mono">
                @{state?.outgoingInvitation?.inviteeUsername || "partner"}
              </span>
              ? They will no longer be able to use the invitation link.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={actionPending}
              onClick={() => setCancelConfirmOpen(false)}
              className="flex-1 h-10 rounded-xl text-xs cursor-pointer"
            >
              Keep Invitation
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={actionPending}
              onClick={handleConfirmCancelOutgoing}
              className="flex-1 h-10 rounded-xl text-xs font-semibold cursor-pointer gap-1.5 shadow-xs"
            >
              {actionPending ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Cancelling...</span>
                </>
              ) : (
                <span>Yes, Cancel</span>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Success Modal Dialog for Cancelled Invitation */}
      <InvitationCancelledDialog
        open={cancelledSuccessOpen}
        onOpenChange={setCancelledSuccessOpen}
        partnerUsername={cancelledPartnerInfo?.username}
        partnerDisplayName={cancelledPartnerInfo?.displayName}
      />

      {/* Supporter Disconnect Confirmation Dialog */}
      <Dialog open={disconnectConfirmOpen} onOpenChange={setDisconnectConfirmOpen}>
        <DialogContent className="max-w-sm rounded-3xl p-6 overflow-hidden">
          <DialogHeader className="text-center space-y-2">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive border border-destructive/20">
              <AlertCircle className="size-6 stroke-[2.2]" />
            </div>
            <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
              Disconnect from {state?.partner?.displayName}?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-left pt-1 space-y-1.5">
              <span>
                You will immediately lose access to {state?.partner?.displayName}&apos;s shared cycle overview and daily notes.
              </span>
              <span className="block font-medium text-foreground">
                Your private information remains private.
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={actionPending}
              onClick={() => setDisconnectConfirmOpen(false)}
              className="flex-1 h-10 rounded-xl text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={actionPending}
              onClick={handleDisconnectSupporter}
              className="flex-1 h-10 rounded-xl text-xs font-semibold cursor-pointer gap-1.5 shadow-xs"
            >
              {actionPending ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Disconnecting...</span>
                </>
              ) : (
                <span>Disconnect</span>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
