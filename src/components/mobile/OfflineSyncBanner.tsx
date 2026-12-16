import { AlertTriangle, CloudOff, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOfflineSyncStore } from '@/lib/mobile/offlineQueue';

export function OfflineSyncBanner() {
  const { isOnline, syncing, items, retryFailed, discardItem } = useOfflineSyncStore();

  const pendingItems = items.filter((i) => i.status === 'pending' || i.status === 'syncing');
  const failedItems = items.filter((i) => i.status === 'failed');

  if (isOnline && pendingItems.length === 0 && failedItems.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-secondary/80 px-4 py-2 text-xs">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <>
              <CloudOff className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span className="font-medium text-amber-600 dark:text-amber-400">
                Offline mode — showing cached data
                {pendingItems.length > 0 ? ` · ${pendingItems.length} pending sync` : ''}
              </span>
            </>
          ) : syncing || pendingItems.length > 0 ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
              <span className="font-medium text-primary">
                Syncing {pendingItems.length} pending change{pendingItems.length === 1 ? '' : 's'}...
              </span>
            </>
          ) : null}

          {failedItems.length > 0 && (
            <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {failedItems.length} action{failedItems.length === 1 ? '' : 's'} failed to sync
              {failedItems[0]?.error ? ` (${failedItems[0].error})` : ''}
            </span>
          )}
        </div>

        {failedItems.length > 0 && (
          <div className="flex items-center gap-1.5">
            {isOnline && (
              <Button
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[11px]"
                onClick={() => void retryFailed()}
              >
                Retry
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-[11px]"
              aria-label="Dismiss failed sync items"
              onClick={() => {
                for (const item of failedItems) {
                  void discardItem(item.id);
                }
              }}
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
