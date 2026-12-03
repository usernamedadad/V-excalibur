"use client";

import { ArrowDown, ArrowUp, ArrowLeft, ArrowRight } from "lucide-react";
import { ChoiceSelect } from "@/components/ui/choice-select";
import type { FlowDirection } from "@/lib/projectApi";
import { useLanguage } from "@/components/LanguageProvider";

interface DirectionSelectorProps {
  direction: FlowDirection;
  onChange: (direction: FlowDirection) => void;
  className?: string;
  disabled?: boolean;
}

const directions: { value: FlowDirection; labelKey: string; icon: typeof ArrowDown }[] = [
  { value: "TD", labelKey: "从上到下", icon: ArrowDown },
  { value: "BT", labelKey: "从下到上", icon: ArrowUp },
  { value: "LR", labelKey: "从左到右", icon: ArrowRight },
  { value: "RL", labelKey: "从右到左", icon: ArrowLeft },
];

export default function DirectionSelector({ direction, onChange, className = "", disabled = false }: DirectionSelectorProps) {
  const { t, locale } = useLanguage();
  const label = (item: typeof directions[number]) => locale === 'en'
    ? ({ TD:'Top to bottom', BT:'Bottom to top', LR:'Left to right', RL:'Right to left' })[item.value] : item.labelKey;
  const current = directions.find((item) => item.value === direction) ?? directions[0];
  const CurrentIcon = current.icon;

  return <ChoiceSelect value={direction} disabled={disabled} label={t("editor.direction")} placeholder={label(current)} appearance="quiet"
    icon={<CurrentIcon className="size-3.5"/>} valueClassName="hidden sm:inline" className={`editor-select ${className}`}
    options={directions.map(item => ({ value: item.value, label: label(item) }))}
    onChange={value => { const next = directions.find(item => item.value === value); if (next) onChange(next.value); }}/>;
}
