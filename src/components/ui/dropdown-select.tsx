import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

const ANIMATION_MS = 175;
const MENU_MAX_HEIGHT = 260;
const SIDE_OFFSET = 6;
const VIEWPORT_PAD = 8;

// Global coordinator ensuring only ONE DropdownSelect can be open at a time
type CloseFn = () => void;
const openDropdownRegistry = new Map<string, CloseFn>();

function notifyOpen(id: string, closeFn: CloseFn) {
  for (const [otherId, otherClose] of openDropdownRegistry.entries()) {
    if (otherId !== id) {
      otherClose();
    }
  }
  openDropdownRegistry.set(id, closeFn);
}

function notifyClosed(id: string) {
  openDropdownRegistry.delete(id);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function DropdownSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  ariaLabel,
  className,
}: DropdownSelectProps) {
  const id = useId();
  const listId = `${id}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [visualState, setVisualState] = useState<'open' | 'closed'>('closed');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [position, setPosition] = useState<MenuPosition>({
    top: 0,
    left: 0,
    width: 220,
    maxHeight: MENU_MAX_HEIGHT,
    placement: 'bottom',
  });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const clearTimers = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const computePosition = useCallback((): MenuPosition | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    const spaceBelow = vh - rect.bottom - SIDE_OFFSET - VIEWPORT_PAD;
    const spaceAbove = rect.top - SIDE_OFFSET - VIEWPORT_PAD;
    const placement: 'bottom' | 'top' =
      spaceBelow < 160 && spaceAbove > spaceBelow ? 'top' : 'bottom';

    const maxHeight = Math.max(
      120,
      Math.min(MENU_MAX_HEIGHT, placement === 'bottom' ? spaceBelow : spaceAbove)
    );

    const width = Math.max(rect.width, 220);
    const maxLeft = vw - width - VIEWPORT_PAD;
    const left = Math.max(VIEWPORT_PAD, Math.min(rect.left, maxLeft));

    const top =
      placement === 'bottom'
        ? rect.bottom + SIDE_OFFSET
        : Math.max(VIEWPORT_PAD, rect.top - SIDE_OFFSET - maxHeight);

    return { top, left, width, maxHeight, placement };
  }, []);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      clearTimers();
      setIsOpen(false);
      setVisualState('closed');
      notifyClosed(id);

      if (prefersReducedMotion()) {
        setIsMounted(false);
      } else {
        closeTimerRef.current = window.setTimeout(() => {
          setIsMounted(false);
          closeTimerRef.current = null;
        }, ANIMATION_MS);
      }

      if (restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [id]
  );

  const openMenu = useCallback(
    (focusStrategy: 'selected' | 'first' | 'last' = 'selected') => {
      clearTimers();
      const pos = computePosition();
      if (pos) setPosition(pos);

      notifyOpen(id, () => closeMenu(false));

      const nextHighlight =
        options.length === 0
          ? -1
          : focusStrategy === 'first'
            ? 0
            : focusStrategy === 'last'
              ? options.length - 1
              : selectedIndex >= 0
                ? selectedIndex
                : 0;

      setHighlightedIndex(nextHighlight);
      setIsOpen(true);
      setIsMounted(true);

      if (prefersReducedMotion()) {
        setVisualState('open');
      } else {
        setVisualState('closed');
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = window.requestAnimationFrame(() => {
            setVisualState('open');
            rafRef.current = null;
          });
        });
      }
    },
    [closeMenu, computePosition, id, options.length, selectedIndex]
  );

  const toggleMenu = useCallback(() => {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu('selected');
    }
  }, [isOpen, closeMenu, openMenu]);

  const selectOption = useCallback(
    (opt: DropdownOption) => {
      onValueChange(opt.value);
      closeMenu(true);
    },
    [onValueChange, closeMenu]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      notifyClosed(id);
    };
  }, [id]);

  // Adjust top position cleanly when opening upward based on actual rendered menu height
  useLayoutEffect(() => {
    if (!isMounted || !isOpen) return;
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    if (position.placement === 'top') {
      const rect = trigger.getBoundingClientRect();
      const actualHeight = menu.getBoundingClientRect().height;
      const top = Math.max(VIEWPORT_PAD, rect.top - SIDE_OFFSET - actualHeight);
      if (Math.abs(top - position.top) > 1) {
        setPosition((prev) => ({ ...prev, top }));
      }
    }
  }, [isMounted, isOpen, position.placement, position.top]);

  // Reposition on scroll / resize while open
  useEffect(() => {
    if (!isOpen) return;
    const updatePos = () => {
      const pos = computePosition();
      if (pos) setPosition(pos);
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [isOpen, computePosition]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    const el = itemRefs.current[highlightedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  // Outside click/tap & Escape handling (works on both desktop mouse and mobile touch)
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      // Ignore clicks on our own trigger (handled by toggle click) or inside menu
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, closeMenu]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
      return;
    }

    if (e.key === 'Tab') {
      if (isOpen) closeMenu(false);
      return;
    }

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu(e.key === 'ArrowDown' ? 'selected' : 'selected');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        openMenu('last');
      }
      return;
    }

    // Open keyboard navigation
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (options.length === 0 ? -1 : (prev + 1) % options.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        options.length === 0 ? -1 : prev <= 0 ? options.length - 1 : prev - 1
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (options.length > 0) setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      if (options.length > 0) setHighlightedIndex(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (highlightedIndex >= 0 && options[highlightedIndex]) {
        selectOption(options[highlightedIndex]);
      } else {
        closeMenu(true);
      }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isMounted ? listId : undefined}
        data-state={isOpen ? 'open' : 'closed'}
        onPointerDown={(e) => {
          // Stop BottomSheet drag handlers from intercepting trigger taps
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          toggleMenu();
        }}
        onKeyDown={handleTriggerKeyDown}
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
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-200 group-data-[state=open]:rotate-180 group-data-[state=open]:text-[var(--accent)]"
          strokeWidth={1.7}
        />
      </button>

      {isMounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            data-state={visualState}
            data-placement={position.placement}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onTransitionEnd={(e) => {
              if (e.target === menuRef.current && !isOpen) {
                clearTimers();
                setIsMounted(false);
              }
            }}
            style={{
              top: position.top,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
            className="select-content-animated glass-popover fixed z-[100] overflow-hidden rounded-2xl p-1"
          >
            <div
              className="astro-scroll p-0.5 overflow-y-auto overscroll-contain"
              style={{ maxHeight: Math.max(100, position.maxHeight - 8) }}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-state={isSelected ? 'checked' : 'unchecked'}
                    data-highlighted={isHighlighted ? '' : undefined}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectOption(opt);
                    }}
                    className={cn(
                      'relative flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-xl py-2 pl-7 pr-2.5 text-left text-xs text-[var(--text-main)] outline-none transition-colors',
                      isHighlighted && 'bg-[var(--bg-input)]',
                      isSelected && 'font-semibold text-[var(--accent)]'
                    )}
                  >
                    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2.2} />
                      )}
                    </span>
                    <span className="truncate">{opt.label}</span>
                    {opt.meta && (
                      <span className="ml-auto shrink-0 font-mono-tabular text-[10px] font-normal text-[var(--text-muted)]">
                        {opt.meta}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
