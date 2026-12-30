"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface LiquidTabItem {
  value: string;
  label: string;
  href?: string;
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

interface LiquidTabsProps {
  items: LiquidTabItem[];
  value: string;
  onChange?: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  layout?: "row" | "column";
}

interface PillRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A tab / segmented control with a sliding liquid-glass pill that morphs between options.
 */
export function LiquidTabs({ items, value, onChange, ariaLabel, className, layout = "row" }: LiquidTabsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const [pill, setPill] = useState<PillRect | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const active = itemRefs.current[value];
    if (!container || !active) return;
    setPill({
      x: active.offsetLeft,
      y: active.offsetTop,
      width: active.offsetWidth,
      height: active.offsetHeight,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    window.addEventListener("resize", measure);
    const fonts = document.fonts?.ready;
    if (fonts) void fonts.then(() => measure());
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const itemClass = (active: boolean) =>
    layout === "column"
      ? cn(
          "relative z-10 flex flex-col items-center gap-0.5 rounded-3xl py-2 text-[10px] font-semibold transition-colors duration-500 ease-out [&_svg]:h-5 [&_svg]:w-5",
          active ? "text-white" : "text-muted hover:text-fg",
        )
      : cn(
          "relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-500 ease-out",
          active ? "text-white" : "text-muted hover:text-fg",
        );

  return (
    <div
      ref={containerRef}
      role={ariaLabel ? "tablist" : undefined}
      aria-label={ariaLabel}
      className={cn("relative", className)}
    >
      {pill && (
        <span
          aria-hidden
          className={cn(
            "liquid-pill pointer-events-none absolute left-0 top-0 z-0",
            layout === "column" ? "rounded-3xl" : "rounded-full",
          )}
          style={{
            width: pill.width,
            height: pill.height,
            transform: `translate3d(${pill.x}px, ${pill.y}px, 0)`,
          }}
        />
      )}
      {items.map((item) => {
        const active = item.value === value;
        const Icon = item.icon;
        const content = (
          <>
            {Icon && <Icon aria-hidden />}
            <span>{item.label}</span>
          </>
        );
        if (item.href) {
          return (
            <Link
              key={item.value}
              href={item.href}
              ref={(node) => {
                itemRefs.current[item.value] = node;
              }}
              aria-current={active ? "page" : undefined}
              className={itemClass(active)}
            >
              {content}
            </Link>
          );
        }
        return (
          <button
            key={item.value}
            type="button"
            ref={(node) => {
              itemRefs.current[item.value] = node;
            }}
            role={ariaLabel ? "tab" : undefined}
            aria-pressed={active}
            aria-selected={ariaLabel ? active : undefined}
            onClick={() => onChange?.(item.value)}
            className={itemClass(active)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
