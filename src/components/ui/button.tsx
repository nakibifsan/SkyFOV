import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:opacity-45 cursor-pointer active:scale-[0.97]',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--accent)] text-white hover:brightness-105 font-semibold shadow-sm',
        ink:
          'bg-[var(--text-main)] text-[var(--bg-root)] hover:opacity-90 font-semibold shadow-sm',
        secondary:
          'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-strong)] hover:border-[var(--text-main)]',
        outline:
          'border border-[var(--border)] bg-transparent text-[var(--text-main)] hover:bg-[var(--bg-input)] hover:border-[var(--border-strong)]',
        ghost:
          'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-input)]',
        destructive:
          'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] hover:opacity-90',
      },
      size: {
        default: 'h-9 px-3.5 py-1.5',
        sm: 'h-8 px-3 text-[11.5px]',
        xs: 'h-7 px-2.5 text-[11px]',
        icon: 'h-10 w-10',
        touch: 'h-11 min-w-[44px] px-3.5 text-xs',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
