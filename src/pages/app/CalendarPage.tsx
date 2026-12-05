import { useMemo, useState } from 'react';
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
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/app/providers/AuthProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { createCalendarEvent, fetchCalendarEvents } from '@/services/productivityService';
import { formatDateTime, toDate } from '@/lib/utils/dates';
import { getFriendlyErrorMessage } from '@/lib/utils/errors';
import type { CalendarEvent } from '@/types';

export function CalendarPage() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<'month' | 'week' | 'day' | 'upcoming'>('month');
  const [typeFilter, setTypeFilter] = useState('all');
  const [open, setOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<CalendarEvent['eventType']>('personal_reminder');
  const [startAt, setStartAt] = useState('');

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !title.trim() || !startAt) return;
    try {
      await createCalendarEvent({
        title: title.trim(),
        eventType,
        startAt,
        scope: eventType === 'school_event' ? 'school' : eventType === 'global_event' ? 'global' : 'personal',
        schoolId: profile.schoolId,
        createdBy: profile.uid,
      });
      toast.success('Event added to calendar.');
      setOpen(false);
      setTitle('');
      void qc.invalidateQueries({ queryKey: ['calendar-events'] });
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Calendar & Deadlines</h1>
            <p className="text-sm text-muted-foreground">
              Track project deadlines, study meetings, school events, and personal reminders.
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4" />
                Add Event
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New Calendar Event</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="evTitle">Title</Label>
                  <Input id="evTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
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
                    <option value="school_event">School Event</option>
                  </Select>
                </div>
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
                  Save Event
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
              <option value="school_event">School Events</option>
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
                      className={`min-h-[82px] rounded-lg border border-border p-1.5 text-xs ${
                        isSameMonth(day, currentDate) ? 'bg-card' : 'bg-secondary/30 opacity-50'
                      }`}
                    >
                      <div className="font-medium">{format(day, 'd')}</div>
                      <div className="mt-1 space-y-1">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <div key={ev.id} className="truncate rounded bg-primary/15 px-1 py-0.5 text-[10px] text-primary">
                            {ev.title}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ) : (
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
                  <div key={ev.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div>
                      <p className="font-medium text-sm">{ev.title}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(ev.startAt)}</p>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {ev.eventType.replace('_', ' ')}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
