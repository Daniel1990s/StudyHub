import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { Ban, Building2, Check, Flag, GraduationCap, Loader2, MapPin, MessageSquare, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, submitReport, unblockUser } from '@/services/communityService';
import {
  cancelChatRequest,
  canMessageUser,
  removeChatConnection,
  respondToChatRequest,
  sendChatRequest,
  subscribeToIncomingChatRequests,
  subscribeToOutgoingChatRequests,
} from '@/services/communicationService';
import { ROLE_LABELS } from '@/constants/roles';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import type { ChatRequest, UserProfile } from '@/types';

const REPORT_REASONS = [
  'Harassment or bullying',
  'Spam',
  'Inappropriate content',
  'Impersonation',
  'Other',
] as const;

export function UserProfileViewPage() {
  const { uid } = useParams<{ uid: string }>();
  const { profile: myProfile, role, refreshAuth } = useAuth();
  const navigate = useNavigate();
  const [incomingReqs, setIncomingReqs] = useState<ChatRequest[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<ChatRequest[]>([]);
  const [busyAction, setBusyAction] = useState<'send' | 'cancel' | 'accept' | 'decline' | 'block' | 'remove' | 'report' | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [removeConnConfirmOpen, setRemoveConnConfirmOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportDescription, setReportDescription] = useState('');

  useEffect(() => {
    if (!myProfile?.uid) return;
    const u1 = subscribeToIncomingChatRequests(myProfile.uid, setIncomingReqs);
    const u2 = subscribeToOutgoingChatRequests(myProfile.uid, setOutgoingReqs);
    return () => {
      u1();
      u2();
    };
  }, [myProfile?.uid]);

  const now = useNow(30_000);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [userLoading, setUserLoading] = useState(true);

  useEffect(() => {
    if (!uid) {
      setUser(null);
      setUserLoading(false);
      return;
    }
    setUserLoading(true);
    return onSnapshot(
      doc(requireDb(), 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          setUser(null);
        } else {
          const data = snap.data() as UserProfile;
          setUser({ ...data, uid: snap.id, email: undefined });
        }
        setUserLoading(false);
      },
      () => {
        setUserLoading(false);
      },
    );
  }, [uid]);

  const isBlockedByMe = Boolean(myProfile?.blockedUserIds?.includes(user?.uid ?? ''));
  const isBlockedEither = isBlockedByMe || Boolean(user?.blockedUserIds?.includes(myProfile?.uid ?? ''));

  const handleToggleBlock = async () => {
    if (!myProfile || !user) return;
    setBusyAction('block');
    try {
      if (isBlockedByMe) {
        await unblockUser(myProfile.uid, user.uid);
        await refreshAuth();
        toast.success(`${user.fullName} has been unblocked.`);
      } else {
        await blockUser(myProfile.uid, user.uid);
        await refreshAuth();
        toast.success(`${user.fullName} has been blocked.`);
      }
      setBlockConfirmOpen(false);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveConnection = async () => {
    if (!myProfile || !user) return;
    setBusyAction('remove');
    try {
      await removeChatConnection(myProfile.uid, user.uid);
      await refreshAuth();
      toast.success(`Removed chat connection with ${user.fullName}.`);
      setRemoveConnConfirmOpen(false);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile || !user || !reportReason.trim()) return;
    setBusyAction('report');
    try {
      await submitReport({
        reporterId: myProfile.uid,
        targetType: 'user',
        targetId: user.uid,
        reason: reportReason,
        description: reportDescription.trim() || undefined,
        schoolId: user.schoolId,
        department: user.department,
      });
      toast.success('Report submitted for administrator review.');
      setReportDialogOpen(false);
      setReportDescription('');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        {userLoading ? (
          <p className="text-sm text-muted-foreground">Loading student profile...</p>
        ) : !user ? (
          <EmptyState
            icon={Users}
            title="Profile not found"
            description="This user profile does not exist or is unavailable."
          />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6">
                <div className="flex items-center gap-4">
                  <Avatar
                    src={user.photoURL}
                    name={user.fullName}
                    size="xl"
                    online={isUserOnline(user, now, { bypassPreference: role === 'super_admin' })}
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-bold">{user.fullName}</h1>
                      <Badge variant="outline">{ROLE_LABELS[user.role]}</Badge>
                    </div>
                    {user.username && <p className="text-sm text-muted-foreground">@{user.username}</p>}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
                      {user.showSchool !== false && (user.schoolName || user.schoolId) && (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" />
                          {user.schoolName || user.schoolId}
                        </span>
                      )}
                      {user.grade && (
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="h-3.5 w-3.5" />
                          {user.grade}
                          {user.department ? ` · ${user.department}` : ''}
                          {user.section ? ` · ${user.section}` : ''}
                        </span>
                      )}
                      {user.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {user.location}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {myProfile && myProfile.uid !== user.uid && (() => {
                  const incoming = incomingReqs.find((r) => r.fromUid === user.uid);
                  const outgoing = outgoingReqs.find((r) => r.toUid === user.uid);
                  const accepted = incoming?.status === 'accepted' || outgoing?.status === 'accepted';
                  const isConnected =
                    accepted ||
                    Boolean(myProfile.connectionIds?.includes(user.uid)) ||
                    Boolean(user.connectionIds?.includes(myProfile.uid));
                  const directCheck = canMessageUser(myProfile, user, accepted);

                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      {isBlockedEither ? (
                        <div className="flex items-center gap-2">
                          <Badge variant="destructive">
                            {isBlockedByMe ? 'Blocked by you — Unblock to chat' : 'Messaging Unavailable (Blocked)'}
                          </Badge>
                        </div>
                      ) : incoming?.status === 'pending' ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busyAction !== null}
                            onClick={() => {
                              setBusyAction('accept');
                              void respondToChatRequest(incoming, 'accepted', myProfile)
                                .then((convId) => {
                                  toast.success(`Chat request from ${user.fullName} accepted.`);
                                  if (convId) navigate(`/app/messages?with=${user.uid}`);
                                })
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                .finally(() => setBusyAction(null));
                            }}
                          >
                            {busyAction === 'accept' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            Accept Request
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyAction !== null}
                            onClick={() => {
                              setBusyAction('decline');
                              void respondToChatRequest(incoming, 'declined', myProfile)
                                .then(() => toast.info('Chat request declined.'))
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                .finally(() => setBusyAction(null));
                            }}
                          >
                            {busyAction === 'decline' ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                            Decline Request
                          </Button>
                        </>
                      ) : directCheck.allowed ? (
                        <Button onClick={() => navigate(`/app/messages?with=${user.uid}`)}>
                          <MessageSquare className="h-4 w-4" />
                          Open Chat
                        </Button>
                      ) : outgoing?.status === 'pending' ? (
                        <>
                          <Badge variant="warning">Chat Request Pending</Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyAction !== null}
                            onClick={() => setCancelConfirmOpen(true)}
                          >
                            {busyAction === 'cancel' ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                            Cancel Request
                          </Button>
                          <Dialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
                            <DialogContent>
                              <DialogHeader>
                                <DialogTitle>Cancel Chat Request?</DialogTitle>
                                <DialogDescription>
                                  Are you sure you want to cancel your pending chat request to {user.fullName}?
                                </DialogDescription>
                              </DialogHeader>
                              <DialogFooter>
                                <Button
                                  variant="outline"
                                  onClick={() => setCancelConfirmOpen(false)}
                                  disabled={busyAction === 'cancel'}
                                >
                                  Keep Request
                                </Button>
                                <Button
                                  variant="destructive"
                                  disabled={busyAction === 'cancel'}
                                  onClick={() => {
                                    setBusyAction('cancel');
                                    void cancelChatRequest(outgoing.id, myProfile.uid)
                                      .then(() => {
                                        toast.success('Chat request canceled.');
                                        setCancelConfirmOpen(false);
                                      })
                                      .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                      .finally(() => setBusyAction(null));
                                  }}
                                >
                                  {busyAction === 'cancel' && <Loader2 className="h-4 w-4 animate-spin" />}
                                  Cancel Request
                                </Button>
                              </DialogFooter>
                            </DialogContent>
                          </Dialog>
                        </>
                      ) : (
                        <>
                          {(outgoing?.status === 'declined' || outgoing?.status === 'rejected') && (
                            <Badge variant="outline">Request Declined</Badge>
                          )}
                          {outgoing?.status === 'canceled' && (
                            <Badge variant="outline">Request Canceled</Badge>
                          )}
                          <Button
                            disabled={busyAction !== null}
                            onClick={() => {
                              setBusyAction('send');
                              void sendChatRequest(myProfile, user)
                                .then(() => toast.success(`Chat request sent to ${user.fullName}.`))
                                .catch((e) => toast.error(getFriendlyErrorMessage(e)))
                                .finally(() => setBusyAction(null));
                            }}
                          >
                            {busyAction === 'send' ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                            {outgoing?.status === 'declined' || outgoing?.status === 'rejected' || outgoing?.status === 'canceled'
                              ? 'Request Chat Again'
                              : 'Send Chat Request'}
                          </Button>
                        </>
                      )}
                      {isConnected && !isBlockedEither && (
                        <Button
                          variant="outline"
                          size="sm"
                          title="Remove connection"
                          onClick={() => setRemoveConnConfirmOpen(true)}
                        >
                          <UserMinus className="h-4 w-4" />
                          Remove Connection
                        </Button>
                      )}
                      <Button
                        variant={isBlockedByMe ? 'secondary' : 'outline'}
                        size={isBlockedByMe ? 'sm' : 'icon'}
                        aria-label={isBlockedByMe ? 'Unblock user' : 'Block user'}
                        title={isBlockedByMe ? 'Unblock user' : 'Block user'}
                        onClick={() => setBlockConfirmOpen(true)}
                      >
                        <Ban className="h-4 w-4" />
                        {isBlockedByMe && 'Unblock'}
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Report user"
                        title="Report user"
                        onClick={() => setReportDialogOpen(true)}
                      >
                        <Flag className="h-4 w-4" />
                      </Button>

                      <Dialog open={blockConfirmOpen} onOpenChange={setBlockConfirmOpen}>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>{isBlockedByMe ? `Unblock ${user.fullName}?` : `Block ${user.fullName}?`}</DialogTitle>
                            <DialogDescription>
                              {isBlockedByMe
                                ? 'Unblocking restores messaging eligibility according to privacy settings. Existing deleted conversations or declined requests will remain unchanged.'
                                : 'Blocking prevents new messages and chat requests between you and this user while preserving existing conversation history.'}
                            </DialogDescription>
                          </DialogHeader>
                          <DialogFooter>
                            <Button variant="outline" onClick={() => setBlockConfirmOpen(false)} disabled={busyAction === 'block'}>
                              Cancel
                            </Button>
                            <Button
                              variant={isBlockedByMe ? 'default' : 'destructive'}
                              disabled={busyAction === 'block'}
                              onClick={() => void handleToggleBlock()}
                            >
                              {busyAction === 'block' && <Loader2 className="h-4 w-4 animate-spin" />}
                              {isBlockedByMe ? 'Unblock User' : 'Block User'}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>

                      <Dialog open={removeConnConfirmOpen} onOpenChange={setRemoveConnConfirmOpen}>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Remove Connection?</DialogTitle>
                            <DialogDescription>
                              Remove {user.fullName} from your connections? Existing conversation history will be preserved, and you can send a new chat request later if neither user is blocked.
                            </DialogDescription>
                          </DialogHeader>
                          <DialogFooter>
                            <Button variant="outline" onClick={() => setRemoveConnConfirmOpen(false)} disabled={busyAction === 'remove'}>
                              Keep Connection
                            </Button>
                            <Button
                              variant="destructive"
                              disabled={busyAction === 'remove'}
                              onClick={() => void handleRemoveConnection()}
                            >
                              {busyAction === 'remove' && <Loader2 className="h-4 w-4 animate-spin" />}
                              Remove Connection
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>

                      <Dialog open={reportDialogOpen} onOpenChange={setReportDialogOpen}>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Report {user.fullName}</DialogTitle>
                            <DialogDescription>
                              Submit a confidential report for administrator review. Your identity is never shown to the reported user.
                            </DialogDescription>
                          </DialogHeader>
                          <form onSubmit={(e) => void handleReportSubmit(e)} className="space-y-4">
                            <div className="space-y-2">
                              <Label htmlFor="profile-report-reason">Reason</Label>
                              <select
                                id="profile-report-reason"
                                value={reportReason}
                                onChange={(e) => setReportReason(e.target.value)}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                {REPORT_REASONS.map((reason) => (
                                  <option key={reason} value={reason}>
                                    {reason}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="profile-report-desc">Additional Details (Optional)</Label>
                              <Textarea
                                id="profile-report-desc"
                                value={reportDescription}
                                onChange={(e) => setReportDescription(e.target.value)}
                                placeholder="Provide context to help administrators review this report..."
                                rows={3}
                              />
                            </div>
                            <DialogFooter>
                              <Button type="button" variant="outline" onClick={() => setReportDialogOpen(false)} disabled={busyAction === 'report'}>
                                Cancel
                              </Button>
                              <Button type="submit" variant="destructive" disabled={busyAction === 'report'}>
                                {busyAction === 'report' && <Loader2 className="h-4 w-4 animate-spin" />}
                                Submit Report
                              </Button>
                            </DialogFooter>
                          </form>
                        </DialogContent>
                      </Dialog>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">About & Academic Info</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {user.bio || 'No biography provided yet.'}
                </p>

                {user.interests && user.interests.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                      Interests
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {user.interests.map((tag) => (
                        <Badge key={tag} variant="secondary">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {user.skills && user.skills.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                      Skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {user.skills.map((skill) => (
                        <Badge key={skill} variant="outline">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
