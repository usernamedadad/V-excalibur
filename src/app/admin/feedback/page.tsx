import type { Metadata } from 'next';
import FeedbackAdmin from '@/components/feedback/FeedbackAdmin';

export const metadata: Metadata = { title: '反馈管理 · V-Excalibur', robots: { index: false, follow: false } };
export default function Page() { return <FeedbackAdmin/>; }
