import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]',
        accent: 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]',
        good: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400',
        caution: 'border-amber-500/30 bg-amber-500/15 text-amber-400',
        warn: 'border-red-500/30 bg-red-500/15 text-red-400',
        secondary: 'border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-muted)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
