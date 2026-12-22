import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-tight transition-colors font-mono-tabular',
  {
    variants: {
      variant: {
        default: 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-main)]',
        accent: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]',
        good: 'border-[var(--border-strong)] bg-[var(--bg-input)] text-[var(--text-main)]',
        caution: 'border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-muted)]',
        warn: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]',
        secondary: 'border-[var(--border)] bg-transparent text-[var(--text-muted)]',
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
