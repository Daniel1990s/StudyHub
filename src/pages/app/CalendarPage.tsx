import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { isAdminRole } from '@/constants/roles';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEvents,
  updateCalendarEvent,
} from '@/services/productivityService';
import { formatDateTime, toDate } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { CalendarEvent } from '@/types';

export function CalendarPage() {
  const { profile, role } = useAuth();
  const qc = useQueryClient();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<'month' | 'week' | 'day' | 'upcoming'>('month');
  const [typeFilter, setTypeFilter] = useState('all');
  const [open, setOpen] = useState(false);

  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [eventType, setEventType] = useState<CalendarEvent['eventType']>('personal_reminder');
  const [eventScope, setEventScope] = useState<'personal' | 'school' | 'global'>('personal');
  const [startAt, setStartAt] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickTask, setQuickTask] = useState('');

  useEffect(() => {
    if (editingEvent) return;
    if (eventType === 'global_event') {
      setEventScope('global');
    } else if (eventType === 'school_event') {
      setEventScope('school');
    } else if (eventType === 'meeting') {
      setEventScope(role === 'super_admin' ? 'global' : role === 'school_admin' ? 'school' : 'personal');
    } else {
      setEventScope('personal');
    }
  }, [eventType, role, editingEvent]);

  const eventsQuery = useQuery({
    queryKey: ['calendar-events', profile?.schoolId, profile?.uid],
    queryFn: () => fetchCalendarEvents(profile?.schoolId, profile?.uid),
  });

  const filteredEvents = useMemo(
    () => (eventsQuery.data ?? []).filter((e) => typeFilter === 'all' || e.eventType === typeFilter),
    [eventsQuery.data, typeFilter]
  );

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentDate));
    const end = endOfWeek(endOfMonth(currentDate));
    return eachDayOfInterval({ start, end });
  }, [currentDate]);

  const toDateTimeLocal = (value: CalendarEvent['startAt']) => {
    const d = toDate(value);
    if (!d) return '';
    return format(d, "yyyy-MM-dd'T'HH:mm");
  };

  const openCreate = () => {
    setEditingEvent(null);
    setTitle('');
    setEventType('personal_reminder');
    setEventScope('personal');
    setStartAt('');
    setOpen(true);
  };

  const openEdit = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setEventType(ev.eventType);
    setEventScope(ev.scope === 'global' || ev.scope === 'school' ? ev.scope : 'personal');
    setStartAt(toDateTimeLocal(ev.startAt));
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !title.trim() || !startAt) return;
    try {
      if (editingEvent) {
        await updateCalendarEvent(editingEvent.id, {
          title: title.trim(),
          eventType,
          startAt,
          description: [location.trim() ? `Location: ${location.trim()}` : '', description.trim()].filter(Boolean).join('\n'),
        });
        toast.success('Event updated.');
      } else {
        const resolvedScope =
          role === 'super_admin'
            ? eventScope
            : role === 'school_admin'
              ? eventScope === 'global'
                ? 'school'
                : eventScope
              : 'personal';
        await createCalendarEvent({
          title: title.trim(),
          description: [location.trim() ? `Location: ${location.trim()}` : '', description.trim()].filter(Boolean).join('\n'),
          eventType,
          startAt,
          scope: resolvedScope,
          schoolId: profile.schoolId,
          createdBy: profile.uid,
        });
        toast.success('Event added to calendar.');
      }
      setOpen(false);
      setEditingEvent(null);
      setTitle('');
      setDescription('');
      setLocation('');
      void qc.invalidateQueries({ queryKey: ['calendar-events'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async (eventId: string) => {
    try {
      await deleteCalendarEvent(eventId);
      toast.success('Event deleted.');
      void qc.invalidateQueries({ queryKey: ['calendar-events'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const canManageEvent = (ev: CalendarEvent) =>
    ev.createdBy === profile?.uid || profile?.role === 'super_admin' || profile?.role === 'school_admin';

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Calendar & Deadlines</h1>
            <p className="text-sm text-muted-foreground">
              Track project deadlines, study meetings, university events, and personal reminders.
            </p>
          </div>
          <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setEditingEvent(null); }}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Event
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingEvent ? 'Edit Calendar Event' : 'New Calendar Event'}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="evTitle">Title</Label>
                  <Input id="evTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="evLoc">Location (optional)</Label>
                    <Input id="evLoc" placeholder="Room / Link" value={location} onChange={(e) => setLocation(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evDesc">Description (optional)</Label>
                    <Input id="evDesc" placeholder="Notes or details" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="evType">Type</Label>
                  <Select
                    id="evType"
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as CalendarEvent['eventType'])}
                  >
                    <option value="personal_reminder">Personal Reminder</option>
                    <option value="project_deadline">Project Deadline</option>
                    <option value="meeting">Study Meeting</option>
                    <option value="school_event">University Event</option>
                    {role === 'super_admin' && <option value="global_event">Global Event</option>}
                  </Select>
                </div>
                {!editingEvent && isAdminRole(role) && (
                  <div className="space-y-1.5">
                    <Label htmlFor="evScope">Visible To</Label>
                    <Select
                      id="evScope"
                      value={eventScope}
                      onChange={(e) => setEventScope(e.target.value as 'personal' | 'school' | 'global')}
                    >
                      {role === 'super_admin' && <option value="global">All Users (Global)</option>}
                      {profile?.schoolId && <option value="school">My University</option>}
                      <option value="personal">Only Me (Personal)</option>
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="evStart">Date & Time</Label>
                  <Input
                    id="evStart"
                    type="datetime-local"
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full">
                  {editingEvent ? 'Update Event' : 'Save Event'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => setCurrentDate((d) => subMonths(d, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[140px] text-center font-semibold text-sm">
              {format(currentDate, 'MMMM yyyy')}
            </span>
            <Button variant="outline" size="icon" onClick={() => setCurrentDate((d) => addMonths(d, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-44 h-9 text-xs">
              <option value="all">All event types</option>
              <option value="personal_reminder">Personal Reminders</option>
              <option value="project_deadline">Project Deadlines</option>
              <option value="meeting">Meetings</option>
              <option value="school_event">University Events</option>
            </Select>
            {(['month', 'week', 'day', 'upcoming'] as const).map((v) => (
              <Button key={v} size="sm" variant={view === v ? 'default' : 'outline'} onClick={() => setView(v)}>
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </Button>
            ))}
          </div>
        </div>

        {view === 'month' ? (
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted-foreground pb-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {days.map((day) => {
                  const dayEvents = filteredEvents.filter((ev) => {
                    const d = toDate(ev.startAt as string);
                    return d ? isSameDay(d, day) : false;
                  });
                  return (
                    <div
                      key={day.toISOString()}
                      onClick={() => setCurrentDate(day)}
                      className={`min-h-[82px] rounded-lg border p-1.5 text-xs cursor-pointer transition-colors ${
                        isSameDay(day, currentDate)
                          ? 'border-primary bg-primary/10'
                          : isSameMonth(day, currentDate)
                            ? 'border-border bg-card hover:bg-secondary/40'
                            : 'border-border bg-secondary/30 opacity-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{format(day, 'd')}</span>
                        {dayEvents.length > 0 && (
                          <div className="flex items-center gap-0.5">
                            {dayEvents.slice(0, 4).map((ev) => {
                              const desc = ev.description ?? '';
                              const dotColor = desc.startsWith('[TASK:')
                                ? 'bg-emerald-500'
                                : desc.startsWith('[NOTE]')
                                  ? 'bg-amber-500'
                                  : ev.eventType === 'personal_reminder'
                                    ? 'bg-rose-500'
                                    : 'bg-primary';
                              return <span key={ev.id} className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />;
                            })}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 space-y-1">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => canManageEvent(ev) && openEdit(ev)}
                            className={`block w-full text-left truncate rounded bg-primary/15 px-1 py-0.5 text-[10px] text-primary ${
                              canManageEvent(ev) ? 'hover:bg-primary/25 cursor-pointer' : 'cursor-default'
                            }`}
                            title={canManageEvent(ev) ? 'Click to edit event' : ev.title}
                          >
                            {ev.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" /> Event</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Task</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" /> Note</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" /> Reminder</span>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {view === 'month' && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-sm">Selected Date: {format(currentDate, 'EEEE, MMM d, yyyy')}</CardTitle>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingEvent(null);
                  setTitle('');
                  setDescription('');
                  setLocation('');
                  setStartAt(`${format(currentDate, 'yyyy-MM-dd')}T09:00`);
                  setOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Event for {format(currentDate, 'MMM d')}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 pt-0">
              <div className="grid gap-2 sm:grid-cols-2">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!profile || !quickNote.trim()) return;
                    await createCalendarEvent({
                      title: quickNote.trim(),
                      description: '[NOTE]',
                      eventType: 'personal_reminder',
                      startAt: `${format(currentDate, 'yyyy-MM-dd')}T09:00`,
                      scope: 'personal',
                      schoolId: profile.schoolId,
                      createdBy: profile.uid,
                    });
                    setQuickNote('');
                    toast.success('Note saved for date.');
                    void qc.invalidateQueries({ queryKey: ['calendar-events'] });
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder={`Add note for ${format(currentDate, 'MMM d')}...`}
                    className="h-8 text-xs"
                  />
                  <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
                    Save Note
                  </Button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!profile || !quickTask.trim()) return;
                    await createCalendarEvent({
                      title: quickTask.trim(),
                      description: '[TASK:todo]',
                      eventType: 'personal_reminder',
                      startAt: `${format(currentDate, 'yyyy-MM-dd')}T10:00`,
                      scope: 'personal',
                      schoolId: profile.schoolId,
                      createdBy: profile.uid,
                    });
                    setQuickTask('');
                    toast.success('Task added.');
                    void qc.invalidateQueries({ queryKey: ['calendar-events'] });
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={quickTask}
                    onChange={(e) => setQuickTask(e.target.value)}
                    placeholder={`Add task for ${format(currentDate, 'MMM d')}...`}
                    className="h-8 text-xs"
                  />
                  <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
                    Add Task
                  </Button>
                </form>
              </div>

              {filteredEvents.filter((ev) => {
                const d = toDate(ev.startAt as string);
                return d ? isSameDay(d, currentDate) : false;
              }).length === 0 ? (
                <p className="text-xs text-muted-foreground">No events, notes, tasks, or reminders on this date.</p>
              ) : (
                filteredEvents
                  .filter((ev) => {
                    const d = toDate(ev.startAt as string);
                    return d ? isSameDay(d, currentDate) : false;
                  })
                  .map((ev) => {
                    const desc = ev.description ?? '';
                    const isTask = desc.startsWith('[TASK:');
                    const isDone = desc.startsWith('[TASK:done]');
                    const isNote = desc.startsWith('[NOTE]');
                    return (
                      <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isTask && canManageEvent(ev) && (
                            <input
                              type="checkbox"
                              checked={isDone}
                              onChange={() => {
                                const iso = toDateTimeLocal(ev.startAt) || `${format(currentDate, 'yyyy-MM-dd')}T10:00`;
                                void updateCalendarEvent(ev.id, {
                                  title: ev.title,
                                  eventType: ev.eventType,
                                  startAt: iso,
                                  description: isDone ? '[TASK:todo]' : '[TASK:done]',
                                }).then(() => void qc.invalidateQueries({ queryKey: ['calendar-events'] }));
                              }}
                            />
                          )}
                          <div className="min-w-0">
                            <p className={`font-semibold truncate ${isDone ? 'line-through text-muted-foreground' : ''}`}>
                              {ev.title}
                            </p>
                            <p className="text-muted-foreground">{formatDateTime(ev.startAt)}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge variant="outline" className="capitalize">
                            {isTask ? (isDone ? 'Done' : 'Task') : isNote ? 'Note' : ev.eventType.replace('_', ' ')}
                          </Badge>
                          {canManageEvent(ev) && (
                            <>
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(ev)}>
                                <Pencil className="h-3 w-3" />
                              </Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => void handleDelete(ev.id)}>
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
              )}
            </CardContent>
          </Card>
        )}

        {view !== 'month' ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarIcon className="h-4 w-4 text-primary" />
                {view === 'day' ? format(currentDate, 'EEEE, MMM d') : 'Scheduled Events'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No events match the selected filter.</p>
              ) : (
                filteredEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div>
                      <p className="font-medium text-sm">{ev.title}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(ev.startAt)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="capitalize">
                        {ev.eventType.replace('_', ' ')}
                      </Badge>
                      {canManageEvent(ev) && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openEdit(ev)}
                            aria-label="Edit event"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => void handleDelete(ev.id)}
                            aria-label="Delete event"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppLayout>
  );
}
