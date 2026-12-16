import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Search, Users } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { useAuth } from '@/app/providers/AuthProvider';
import {
  subscribeToApprovedChatDirectory,
  subscribeToConversations,
} from '@/services/communicationService';
import { formatRelativeTime } from '@/lib/utils/dates';
import { isUserOnline, useNow } from '@/lib/utils/presence';
import type { Conversation, UserProfile } from '@/types';

export function RecentChatsWidget({
  limitCount = 8,
  showContacts = true,
  title = 'Recent Conversations',
}: {
  limitCount?: number;
  showContacts?: boolean;
  title?: string;
}) {
  const { profile, role } = useAuth();
  const now = useNow(30_000);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [directory, setDirectory] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!profile?.uid) return;
    const u1 = subscribeToConversations(profile.uid, setConversations);
    const u2 = subscribeToApprovedChatDirectory(setDirectory);
    return () => {
      u1();
      u2();
    };
  }, [profile?.uid]);

  const usersMap = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of directory) {
      map[u.uid] = u;
    }
    return map;
  }, [directory]);

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((c) => {
        if (!q) return true;
        if (c.type === 'group') {
          return (c.title ?? 'Group Chat').toLowerCase().includes(q);
        }
        const otherUid = c.participantIds.find((id) => id !== profile?.uid);
        const contact = otherUid ? usersMap[otherUid] : undefined;
        return (
          (contact?.fullName ?? c.title ?? '').toLowerCase().includes(q) ||
          (c.lastMessage ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, limitCount);
  }, [conversations, search, profile?.uid, usersMap, limitCount]);

  const quickContacts = useMemo(() => {
    return directory
      .filter((u) => u.uid !== profile?.uid)
      .slice(0, 6);
  }, [directory, profile?.uid]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquare className="h-4 w-4 text-primary" />
          {title}
        </CardTitle>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to="/app/messages?tab=people">
              <Users className="h-3.5 w-3.5" />
              Contacts
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/app/messages">Open Chats</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="h-9 pl-8 text-xs"
          />
        </div>

        {showContacts && quickContacts.length > 0 && (
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {quickContacts.map((person) => (
              <Link
                key={person.uid}
                to={`/app/users/${person.uid}`}
                className="flex shrink-0 flex-col items-center gap-1 text-center w-14"
              >
                <Avatar
                  src={person.photoURL}
                  name={person.fullName}
                  size="sm"
                  online={isUserOnline(person, now, { bypassPreference: role === 'super_admin' })}
                />
                <span className="w-full truncate text-[10px] text-muted-foreground">
                  {person.fullName.split(' ')[0]}
                </span>
              </Link>
            ))}
          </div>
        )}

        {filteredConvs.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No conversations yet. Start chatting with classmates in Contacts.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
            {filteredConvs.map((c) => {
              const otherUid = c.type === 'direct' ? c.participantIds.find((id) => id !== profile?.uid) : undefined;
              const contact = otherUid ? usersMap[otherUid] : undefined;
              const displayName =
                c.type === 'group'
                  ? c.title || 'Group Chat'
                  : contact?.fullName || c.title || 'Direct Conversation';
              const unread = (profile?.uid && c.unreadCounts?.[profile.uid]) || 0;
              const online =
                c.type === 'direct'
                  ? isUserOnline(contact, now, { bypassPreference: role === 'super_admin' })
                  : false;

              return (
                <Link
                  key={c.id}
                  to={`/app/messages?chat=${c.id}`}
                  className="flex items-center justify-between gap-3 p-3 hover:bg-secondary/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={c.type === 'group' ? c.photoURL : contact?.photoURL}
                      name={displayName}
                      size="sm"
                      online={online}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{displayName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.lastMessage || 'Open conversation'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {c.lastMessageAt ? (
                      <span className="text-[10px] text-muted-foreground">
                        {formatRelativeTime(c.lastMessageAt)}
                      </span>
                    ) : null}
                    {unread > 0 && (
                      <Badge className="h-5 min-w-5 px-1.5 text-[10px]">{unread}</Badge>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
