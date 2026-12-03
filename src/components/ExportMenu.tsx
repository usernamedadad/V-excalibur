"use client";

import { useRef, useState } from "react";
import { ChevronDown, Download, FileImage, FileText, LoaderCircle } from "lucide-react";
import { useLanguage } from "./LanguageProvider";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/menu";
import { Button } from "./ui/button";

interface Props {
  nativeLabel: string;
  onNative: () => void | Promise<void>;
  onSvg: (selectedOnly: boolean) => void | Promise<void>;
  onPng: (selectedOnly: boolean) => void | Promise<void>;
  selectionAvailable?: boolean;
  disabled?: boolean;
}

export default function ExportMenu(props: Props) {
  const { locale } = useLanguage();
  const en = locale === "en";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(false);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const run = async (action: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); setOpen(false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : (en ? "Export failed. Try again." : "导出失败，请重试。")); }
    finally { setBusy(false); }
  };
  const scope = selected && Boolean(props.selectionAvailable);
  return <div className="editor-export">
    <Menu open={open} modal={false} onOpenChange={value => { setOpen(value); if (value) setError(""); }}>
      <MenuTrigger ref={trigger} disabled={props.disabled || busy} aria-label={en ? "Export" : "导出"} title={en ? "Export" : "导出"} render={<Button variant="ghost" size="xs" className="editor-control editor-export-trigger" />}>
        {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
        <span data-toolbar-label>{en ? "Export" : "导出"}</span>
        <ChevronDown className="size-3" data-toolbar-indicator aria-hidden="true"/>
      </MenuTrigger>
      <MenuContent aria-label={en ? "Export formats" : "导出格式"} className="w-56">
        <MenuItem disabled={busy} closeOnClick={false} onClick={() => void run(props.onNative)}><FileText className="size-4" />{props.nativeLabel}</MenuItem>
        <MenuSeparator className="studio-menu-separator" />
        {props.selectionAvailable && <MenuCheckboxItem checked={selected} disabled={busy} onCheckedChange={setSelected}>{en ? "Selection (SVG / PNG)" : "仅选区（SVG / PNG）"}</MenuCheckboxItem>}
        <MenuItem disabled={busy} closeOnClick={false} onClick={() => void run(() => props.onSvg(scope))}><FileImage className="size-4" />SVG</MenuItem>
        <MenuItem disabled={busy} closeOnClick={false} onClick={() => void run(() => props.onPng(scope))}><FileImage className="size-4" />PNG</MenuItem>
        {error && <p role="alert" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      </MenuContent>
    </Menu>
  </div>;
}
