import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Calendar, Megaphone, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function QuickAccessSheet({
  open,
  onClose,
  unreadNotifications = 0,
}: {
  open: boolean;
  onClose: () => void;
  unreadNotifications?: number;
}) {
  const navigate = useNavigate();
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      document.body.dataset.quickSheetOpen = '1';
    } else {
      delete document.body.dataset.quickSheetOpen;
    }
    return () => {
      delete document.body.dataset.quickSheetOpen;
    };
  }, [open]);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const items = [
    {
      label: 'Calendar',
      description: 'Events, deadlines & notes',
      to: '/app/calendar',
      icon: Calendar,
      badge: 0,
    },
    {
      label: 'Notifications',
      description: 'Alerts & activity updates',
      to: '/app/notifications',
      icon: Bell,
      badge: unreadNotifications,
    },
    {
      label: 'Quick Search',
      description: 'Students, projects & resources',
      to: '/app/search',
      icon: Search,
      badge: 0,
    },
    {
      label: 'Announcements',
      description: 'Campus notices & active polls',
      to: '/app/announcements',
      icon: Megaphone,
      badge: 0,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[1px] animate-in fade-in duration-150"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Access"
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          if (touchStartY.current === null) return;
          const delta = (e.touches[0]?.clientY ?? 0) - touchStartY.current;
          if (delta > 60) {
            touchStartY.current = null;
            onClose();
          }
        }}
        onTouchEnd={() => {
          touchStartY.current = null;
        }}
        className="relative z-10 w-full max-w-lg rounded-t-2xl border-t border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Quick Access</h2>
            <p className="text-xs text-muted-foreground">Jump directly to tools and updates</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Close quick access" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => go(item.to)}
                className="flex items-start gap-3 rounded-xl border border-border bg-secondary/40 p-3.5 text-left transition-colors hover:bg-secondary active:scale-[0.99]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-medium">{item.label}</span>
                    {item.badge > 0 && (
                      <Badge variant="destructive" className="h-5 min-w-5 px-1.5 text-[10px]">
                        {item.badge > 99 ? '99+' : item.badge}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
