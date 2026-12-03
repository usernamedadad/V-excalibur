"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { useLanguage } from "./LanguageProvider";
import { promptReuseAction } from "@/lib/composerPrompt";

interface Props {
  prompt: string;
  draft: string;
  disabled: boolean;
  onReuse: (prompt: string) => void;
  label?: string;
}

export default function PromptReuseButton({ prompt, draft, disabled, onReuse, label }: Props) {
  const { t } = useLanguage();
  const [confirming, setConfirming] = useState(false);
  const buttonClass = "inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40";
  const reuse = () => {
    const action = promptReuseAction(draft, prompt, disabled);
    if (action === "ignore") return;
    if (action === "confirm") { setConfirming(true); return; }
    setConfirming(false);
    onReuse(prompt);
  };
  if (!prompt.trim()) return null;
  if (confirming) return <span role="group" aria-label={t("editor.replaceDraft")} className="flex flex-wrap items-center gap-2">
    <span className="text-[11px] text-slate-500">{t("editor.replaceDraft")}</span>
    <button type="button" disabled={disabled} className={buttonClass} onClick={() => { if (disabled) return; setConfirming(false); onReuse(prompt); }}>{t("editor.replace")}</button>
    <button type="button" className={buttonClass} onClick={() => setConfirming(false)}>{t("common.cancel")}</button>
  </span>;
  return <button type="button" disabled={disabled} onClick={reuse} className={buttonClass}>
    <Pencil className="size-3" />{label || t("editor.reusePrompt")}
  </button>;
}
