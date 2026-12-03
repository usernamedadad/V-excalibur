import { Loader2 } from 'lucide-react';
import { imageProgressText, type ImageProgress } from '@/lib/shared/imageWorkflow';

export default function ImageProcessingStatus({ value, en = false }: { value?: ImageProgress; en?: boolean }) {
  if (!value) return null;
  return <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
    <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"/>
    <span>{imageProgressText(value, en)}</span>
  </div>;
}
