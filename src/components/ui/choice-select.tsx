"use client";

import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type ChoiceOption = { value: string; label: string; disabled?: boolean };

/** Shared compact selection control, with keyboard navigation and a portalled menu. */
export function ChoiceSelect({ value, options, placeholder, label, disabled, onChange, className, icon, valueClassName, displayValue, appearance = "outline" }: {
  value: string; options: ChoiceOption[]; placeholder: string; label: string;
  disabled?: boolean; onChange: (value: string) => void;
  className?: string; icon?: ReactNode;
  valueClassName?: string;
  displayValue?: string;
  appearance?: "outline" | "quiet";
}) {
  const selectionLabel = displayValue || options.find(option => option.value === value)?.label || placeholder;
  return <Select.Root value={value || null} items={options} disabled={disabled} modal={false}
    onValueChange={(next) => onChange(next || "")}>
    <Select.Trigger aria-label={label} title={appearance === "quiet" ? `${label} · ${selectionLabel}` : undefined} data-appearance={appearance} className={cn(buttonVariants({ variant: appearance === "quiet" ? "ghost" : "outline", size: "xs" }), "studio-select max-w-64 justify-between font-normal", className)}>
      {icon}
      <Select.Value data-slot="choice-value" placeholder={placeholder} className={cn("truncate", valueClassName)}>{displayValue}</Select.Value>
      <Select.Icon data-slot="choice-indicator"><ChevronDown className="size-3 text-slate-400" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner alignItemWithTrigger={false} side="bottom" align={appearance === "quiet" ? "center" : "start"} sideOffset={appearance === "quiet" ? 6 : 8} positionMethod="fixed" className="z-[70] outline-none">
        <Select.Popup data-slot="select-popup" data-appearance={appearance} className="studio-menu studio-select-popup min-w-[var(--anchor-width)] p-1 text-sm">
          <Select.List>
            {options.map((option) => <Select.Item key={option.value} value={option.value} disabled={option.disabled}
              className="studio-menu-item relative flex cursor-default items-center gap-2 py-2 pl-7 pr-3 outline-none data-disabled:opacity-40">
              <Select.ItemIndicator className="absolute left-2"><Check className="size-3" /></Select.ItemIndicator>
              <Select.ItemText>{option.label}</Select.ItemText>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}
