import * as React from 'react';
import { cn } from '@/lib/utils/cn';

export interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

function getInitials(name?: string): string {
  if (!name) return 'SH';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({ src, name, size = 'md', online, className }: AvatarProps) {
  const [imgError, setImgError] = React.useState(false);

  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full', SIZE_MAP[size], className)}>
      {src && !imgError ? (
        <img
          src={src}
          alt={name ?? 'User avatar'}
          onError={() => setImgError(true)}
          className="h-full w-full rounded-full object-cover border border-border"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-primary/15 font-semibold text-primary border border-primary/20">
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-emerald-500"
        />
      )}
    </div>
  );
}
