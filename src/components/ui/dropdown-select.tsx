import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DropdownOption {
  value: string;
  label: string;
  meta?: string;
}

interface DropdownSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function DropdownSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  ariaLabel,
  className,
}: DropdownSelectProps) {
  const selected = options.find((o) => o.value === value);

  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        className={cn(
          'group flex h-9 w-full items-center justify-between gap-2 rounded-xl border-[0.5px] border-[var(--border)] bg-[var(--bg-input)] px-3 text-left text-xs text-[var(--text-main)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--glass-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 data-[state=open]:border-[var(--accent)]/50 data-[state=open]:bg-[var(--bg-panel)] data-[state=open]:shadow-sm cursor-pointer',
          className
        )}
      >
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="truncate font-medium">
            {selected ? selected.label : placeholder}
          </span>
          {selected?.meta && (
            <span className="hidden shrink-0 font-mono-tabular text-[10px] text-[var(--text-muted)] sm:inline">
              {selected.meta}
            </span>
          )}
        </div>
        <SelectPrimitive.Icon asChild>
          <ChevronDown
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-200 group-data-[state=open]:rotate-180 group-data-[state=open]:text-[var(--accent)]"
            strokeWidth={1.7}
          />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          align="start"
          className="select-content-animated glass-popover z-[100] max-h-[260px] w-[var(--radix-select-trigger-width)] min-w-[220px] overflow-hidden rounded-2xl p-1"
        >
          <SelectPrimitive.Viewport className="astro-scroll p-0.5 max-h-[252px] overflow-y-auto">
            {options.map((opt) => (
              <SelectPrimitive.Item
                key={opt.value}
                value={opt.value}
                className="relative flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-xl py-2 pl-7 pr-2.5 text-xs text-[var(--text-main)] outline-none transition-colors data-[highlighted]:bg-[var(--bg-input)] data-[state=checked]:font-semibold data-[state=checked]:text-[var(--accent)]"
              >
                <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2.2} />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>
                  <span className="truncate">{opt.label}</span>
                </SelectPrimitive.ItemText>
                {opt.meta && (
                  <span className="ml-auto shrink-0 font-mono-tabular text-[10px] font-normal text-[var(--text-muted)]">
                    {opt.meta}
                  </span>
                )}
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
