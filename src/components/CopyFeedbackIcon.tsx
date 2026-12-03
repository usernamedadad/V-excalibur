import { Check, Copy } from 'lucide-react';
import './CopyFeedbackIcon.css';

export default function CopyFeedbackIcon({ copied }: { copied: boolean }) {
  return <span className="copy-feedback-icon" data-copied={copied} aria-hidden="true">
    <Copy size={14} className="copy-feedback-original"/>
    {copied && <Check size={14} className="copy-feedback-check"/>}
  </span>;
}
