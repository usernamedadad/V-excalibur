"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link2, ImagePlus, Paperclip, Plus, X } from "lucide-react";
import { Menu, MenuTrigger, MenuContent, MenuItem } from './ui/menu';
import { useLanguage } from "./LanguageProvider";
import { type HomeAttachment } from "@/lib/homeDraft";
import { appendAttachmentFiles, MAX_HOME_ATTACHMENTS } from '@/lib/attachments/inputFiles';
import PendingImage from "./attachments/PendingImage";
import ImageCropDialog from "./attachments/ImageCropDialog";
import DocumentAttachmentCard from './attachments/DocumentAttachmentCard';
import './HomeAttachments.css';

export default function HomeAttachments({ items, onChange, disabled, prompt = "", editor = false, fileInputId, imagesOnly = false, compact = false, scope = "home", actions, tools, toolbarAtEnd = false }: {
  items: HomeAttachment[]; onChange: (items: HomeAttachment[]) => void; disabled: boolean; prompt?: string; editor?: boolean; fileInputId?: string; imagesOnly?: boolean; compact?: boolean; scope?: string;
  actions?: ReactNode;
  tools?: ReactNode;
  toolbarAtEnd?: boolean;
}) {
  const { locale } = useLanguage();
  const en = locale === "en";
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const linkTrigger = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<{ id: string; file: File; source: File; scope: string }>();
  const latest = useRef({ items, disabled, onChange, scope });
  latest.current = { items, disabled, onChange, scope };
  const cropItem = cropping && cropping.scope === scope && !disabled && items.find(item => item.id === cropping.id && item.file === cropping.file);
  useEffect(() => { if (!cropItem) setCropping(undefined); }, [cropItem]);
  useEffect(() => {
    if (linkOpen) linkInput.current?.focus();
  }, [linkOpen]);
  const append = (item: HomeAttachment) => {
    if (items.length >= MAX_HOME_ATTACHMENTS) throw new Error(en ? "Up to 6 attachments." : "最多添加 6 个附件。");
    onChange([...items, item]);
    setError("");
  };
  const addFiles = (files: File[]) => {
    try {
      onChange(appendAttachmentFiles(items, files, en, editor, imagesOnly));
      setError("");
    } catch (failure) { setError((failure as Error).message); }
  };
  const addLink = () => {
    try {
      const parsed = new URL(url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(en ? "Use an HTTP or HTTPS link." : "请输入 HTTP 或 HTTPS 链接。");
      append({ id: crypto.randomUUID(), name: parsed.hostname, url: parsed.href });
      setUrl(""); setLinkOpen(false);
      if (toolbarAtEnd) linkTrigger.current?.focus();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid link"); }
  };
  const toolbar = <div className="attachment-toolbar">
      <div className="attachment-tools">
      {imagesOnly ? <button type="button" className="attachment-tool" disabled={disabled} onClick={() => fileInput.current?.click()}><ImagePlus className="size-4"/>{en ? 'Upload image' : '上传图片'}</button>
        : <Menu><MenuTrigger ref={linkTrigger} type="button" disabled={disabled} className="attachment-tool composer-icon-tool" aria-label={en ? 'Add attachment or link' : '添加附件或链接'} title={en ? 'Add attachment or link' : '添加附件或链接'}><Plus size={19}/></MenuTrigger>
          <MenuContent side="top" align="start">
            <MenuItem onClick={() => fileInput.current?.click()}><Paperclip size={16}/>{en ? 'Upload file' : '上传文件'}</MenuItem>
            <MenuItem onClick={() => setLinkOpen(value => !value)}><Link2 size={16}/>{en ? 'Add link' : '添加链接'}</MenuItem>
          </MenuContent></Menu>}
      {tools}
      </div>
      {actions}
    </div>;
  return <div className={`attachment-picker ${compact ? "is-compact" : ""}`} onDragOver={event => { event.preventDefault(); }} onDrop={event => {
    event.preventDefault(); event.stopPropagation();
    if (!disabled) addFiles(Array.from(event.dataTransfer.files));
  }}>
    <input ref={fileInput} id={fileInputId} aria-label={en ? 'Upload attachment' : '上传附件'} type="file" className="sr-only" tabIndex={-1} disabled={disabled} accept={imagesOnly ? "image/png,image/jpeg,image/webp,image/gif" : "image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.md,.markdown,.txt,.json,.csv,.yaml,.yml,.xml,.html,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.cs,.go,.rs,.rb,.php,.sh,.ps1,.sql,.css,.vue"} onChange={event => {
      const file = event.target.files?.[0]; if (file) addFiles([file]); event.target.value = '';
    }}/>
    {!toolbarAtEnd && toolbar}
    {items.length > 0 && <div className="attachment-list">
      {items.map(item => item.file?.type.startsWith("image/") ? <div key={item.id} className="attachment-image-tile"><PendingImage item={item} compact={compact} prompt={prompt} disabled={disabled}

          onCrop={() => setCropping({ id: item.id, file: item.file!, source: item.originalFile || item.file!, scope })}
          onRestore={item.originalFile ? () => onChange(items.map(value => value.id === item.id ? { ...value, file: item.originalFile, name: item.originalFile!.name, originalFile: undefined } : value)) : undefined} />
        <button type="button" className="attachment-remove" disabled={disabled} aria-label={`${en ? "Remove" : "移除"} ${item.name}`} onClick={() => onChange(items.filter(value => value.id !== item.id))}><X size={15} /></button>
      </div> : <DocumentAttachmentCard key={item.id} item={item} prompt={prompt} compact={compact} english={en} disabled={disabled}
        onPurpose={purpose => onChange(items.map(value => value.id === item.id ? { ...value, documentPurpose: purpose } : value))}
        onRemove={() => onChange(items.filter(value => value.id !== item.id))} />)}
    </div>}
    {linkOpen && <div className="attachment-link-form"><input ref={linkInput} aria-label={en ? "Reference URL" : "参考链接"} type="url" value={url} disabled={disabled} onChange={event => setUrl(event.target.value)} onKeyDown={event => {
      if (event.key === "Enter") { event.preventDefault(); addLink(); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setLinkOpen(false); setError(''); linkTrigger.current?.focus(); }
    }} placeholder="https://" /><button type="button" disabled={disabled} onClick={addLink}>{en ? "Add" : "添加"}</button>
      <button type="button" className="attachment-link-cancel" aria-label={en ? 'Cancel link' : '取消添加链接'} disabled={disabled}
        onClick={() => { setLinkOpen(false); setError(''); linkTrigger.current?.focus(); }}><X size={15}/></button></div>}
    {error && <p role="alert" className="attachment-error">{error}</p>}
    {toolbarAtEnd && toolbar}
    {cropping && cropItem && <ImageCropDialog key={`${cropping.id}:${cropping.file.name}`} file={cropping.source} en={en} editor={editor}
      onCancel={() => setCropping(undefined)} onConfirm={file => {
        const current = latest.current;
        if (!current.disabled && current.scope === cropping.scope && current.items.some(item => item.id === cropping.id && item.file === cropping.file)) {
          current.onChange(current.items.map(item => item.id === cropping.id ? { ...item, file, name: file.name, originalFile: cropping.source } : item));
        }
        setCropping(undefined);
      }} />}
  </div>;
}
