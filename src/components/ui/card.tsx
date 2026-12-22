import * as React from 'react';
import { cn } from '../../lib/utils';

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'rounded-2xl border-[0.5px] border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-main)]',
        className
      )}
      {...props}
    />
  )
);
Card.displayName = 'Card';

export { Card };
