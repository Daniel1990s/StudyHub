import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { Ban, Building2, Check, Flag, GraduationCap, Loader2, MapPin, MessageSquare, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { requireDb } from '@/lib/firebase/config';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { blockUser, submitReport } from '@/services/communityService';
import {
  cancelChatRequest,
  canMessageUser,
  respondToChatRequest,
  sendChatRequest,
  subscribeToIncomingChatRequests,
  subscribeToOutgoingChatRequests,
} from '@/services/communicationService';
import { ROLE_LABELS } from '@/constants/roles';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { ChatRequest, UserProfile } from '@/types';

export function UserProfileViewPage() {
  const { uid } = useParams<{ uid: string }>();
  const { profile: myProfile } = useAuth();
  const navigate = useNavigate();
  const [incomingReqs, setIncomingReqs] = useState<ChatRequest[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<ChatRequest[]>([]);
  const [busyAction, setBusyAction] = useState<'send' | 'cancel' | 'accept' | 'decline' | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  useEffect(() => {
    if (!myProfile?.uid) return;
    const u1 = subscribeToIncomingChatRequests(myProfile.uid, setIncomingReqs);
    const u2 = subscribeToOutgoingChatRequests(myProfile.uid, setOutgoingReqs);
    return () => {
      u1();
      u2();
    };
  }, [myProfile?.uid]);

  const userQuery = useQuery({
    queryKey: ['user-profile', uid],
    enabled: Boolean(uid),
    queryFn: async () => {
      const snap = await getDoc(doc(requireDb(), 'users', uid!));
      if (!snap.exists()) return null;
      const data = snap.data() as UserProfile;
      return { ...data, uid: snap.id, email: undefined };
    },
  });

  const user = userQuery.data;

  const handleBlock = async () => {
    if (!myProfile || !user) return;
    if (!window.confirm(`Block ${user.fullName}?`)) return;
    try {
      await blockUser(myProfile.uid, user.uid);
      toast.success(`${user.fullName} has been blocked.`);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleReport = async () => {
    if (!myProfile || !user) return;
    const reason = window.prompt(`Why are you reporting ${user.fullName}?`);
    if (!reason?.trim()) return;
    try {
      await submitReport({
        reporterId: myProfile.uid,
        targetType: 'user',
        targetId: user.uid,
        reason: reason.trim(),
        schoolId: user.schoolId,
      });
      toast.success('Report submitted to moderators.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        {userQuery.isLoading ? (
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
                    online={user.onlineStatusPreference}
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
                  const directCheck = canMessageUser(myProfile, user, accepted);

                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      {incoming?.status === 'pending' ? (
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
                            Accept Chat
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
                            Decline
                          </Button>
                        </>
                      ) : directCheck.allowed ? (
                        <Button onClick={() => navigate(`/app/messages?with=${user.uid}`)}>
                          <MessageSquare className="h-4 w-4" />
                          Message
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
                      <Button variant="outline" size="icon" aria-label="Block user" onClick={() => void handleBlock()}>
                        <Ban className="h-4 w-4" />
                      </Button>
                      <Button variant="outline" size="icon" aria-label="Report user" onClick={() => void handleReport()}>
                        <Flag className="h-4 w-4" />
                      </Button>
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
