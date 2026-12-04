import * as React from 'react';
import { cn } from '@/lib/utils/cn';

export type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-primary/15 text-primary border-transparent',
  secondary: 'bg-secondary text-secondary-foreground border-transparent',
  destructive: 'bg-destructive/15 text-destructive border-transparent',
  success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-transparent',
  warning: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-transparent',
  outline: 'border-border text-foreground bg-transparent',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
