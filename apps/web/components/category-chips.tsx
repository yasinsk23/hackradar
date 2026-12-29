"use client";

import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export interface ChipOption {
  id: string;
  name: string;
  category?: string | null;
}

interface PickerProps {
  options: ChipOption[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  grouped?: boolean;
  emptyLabel?: string;
}

export function ChipPicker({ options, selected, onToggle, grouped = false, emptyLabel = "No options available." }: PickerProps) {
  if (options.length === 0) return <p className="text-sm text-muted">{emptyLabel}</p>;

  const renderChip = (option: ChipOption) => {
    const active = selected.has(option.id);
    return (
      <button
        key={option.id}
        type="button"
        onClick={() => onToggle(option.id)}
        aria-pressed={active}
        className={cn("chip", active && "chip-active")}
      >
        {active && <Check className="h-3 w-3" aria-hidden />}
        {option.name}
      </button>
    );
  };

  if (!grouped) return <div className="flex flex-wrap gap-2">{options.map(renderChip)}</div>;

  const groups = new Map<string, ChipOption[]>();
  for (const option of options) {
    const key = option.category ?? "Other";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(option);
  }

  return (
    <div className="space-y-4">
      {Array.from(groups.entries()).map(([category, items]) => (
        <div key={category}>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{category}</p>
          <div className="flex flex-wrap gap-2">{items.map(renderChip)}</div>
        </div>
      ))}
    </div>
  );
}
