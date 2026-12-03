"use client";

import { Palette } from "lucide-react";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useLanguage } from "@/components/LanguageProvider";
import type { MermaidAppearance } from "@/lib/mermaidAppearance";

export default function MermaidAppearanceSelector({ value, onChange, disabled = false }: { value: MermaidAppearance; onChange: (value: string) => void; disabled?: boolean }) {
  const { locale } = useLanguage();
  const en = locale === "en";
  return <ChoiceSelect value={value} disabled={disabled} onChange={onChange} label={en ? "Canvas style" : "画布风格"}
    placeholder={en ? "Default" : "默认"} className="editor-select" appearance="quiet" icon={<Palette className="size-3.5"/>}
    options={[{ value: "studio", label: en ? "Default" : "默认" }, { value: "soft", label: en ? "Color" : "色彩" }, { value: "sketch", label: en ? "Sketch" : "草图" }]}/>;
}
