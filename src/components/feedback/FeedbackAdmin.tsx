"use client";
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Inbox, LogOut, RefreshCw } from 'lucide-react';
import type { FeedbackItem } from '@/lib/server/feedback/store';
import './feedback.css';

export default function FeedbackAdmin() {
  const [authenticated, setAuthenticated] = useState(false), [checking, setChecking] = useState(true);
  const [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [items, setItems] = useState<FeedbackItem[]>([]), [selected, setSelected] = useState<string>();
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const reset = useCallback(() => { setAuthenticated(false); setItems([]); setSelected(undefined); }, []);
  const load = useCallback(async () => {
    const response = await fetch('/api/feedback/admin/items', { cache: 'no-store' });
    if (response.status === 401) { reset(); return; }
    const result = await response.json(); if (!response.ok) throw Error(result.message || '读取反馈失败');
    setItems(result.items);
  }, [reset]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/feedback/admin/session', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.ok) { setAuthenticated(true); await load(); }
      else if (response.status !== 401) setError('管理服务暂不可用，请稍后重试');
    }).catch(() => { if (!controller.signal.aborted) setError('无法连接管理服务'); }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [load]);
  async function login(event: React.FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const response = await fetch('/api/feedback/admin/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const result = await response.json(); if (!response.ok) throw Error(result.message || '登录失败');
      setPassword(''); setAuthenticated(true); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : '登录失败'); }
    finally { setBusy(false); }
  }
  async function logout() {
    setError('');
    try {
      const response = await fetch('/api/feedback/admin/session', { method: 'DELETE' });
      if (!response.ok) throw Error('退出失败，请重试'); reset();
    } catch (reason) { setError(reason instanceof Error ? reason.message : '退出失败'); }
  }
  async function update(item: FeedbackItem) {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/feedback/admin/items', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, state: item.state === 'done' ? 'pending' : 'done' }) });
      if (response.status === 401) { reset(); return; }
      const result = await response.json(); if (!response.ok) throw Error(result.message || '更新失败');
      await load(); setSelected(undefined);
    } catch (reason) { setError(reason instanceof Error ? reason.message : '更新失败'); }
    finally { setBusy(false); }
  }
  if (checking) return <main className="feedback-admin-login"><p role="status">正在连接…</p></main>;
  if (!authenticated) return <main className="feedback-admin-login"><form onSubmit={login} className="feedback-form">
    <Link href="/" className="feedback-back"><ArrowLeft size={16}/>V-excalibur</Link><h1>反馈管理</h1>
    <label>管理员密码<input type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={event => setPassword(event.target.value)}/></label>
    {error && <p className="feedback-error" role="alert">{error}</p>}
    <button className="feedback-primary" disabled={busy}>{busy ? '正在登录…' : '登录'}</button>
  </form></main>;
  const visible = items.filter(item => item.state === tab), current = visible.find(item => item.id === selected);
  const date = (value: string) => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  return <main className={`feedback-admin${current ? ' has-selection' : ''}`}>
    <header><div><Link href="/">V-excalibur</Link><h1>反馈管理</h1></div><div className="feedback-admin-tools">
      <button title="刷新" aria-label="刷新" onClick={() => { setError(''); void load().catch(() => setError('刷新失败')); }}><RefreshCw size={17}/></button>
      <button onClick={() => void logout()}><LogOut size={16}/>退出</button></div></header>
    {error && <p className="feedback-error" role="alert">{error}</p>}
    <div className="feedback-admin-body"><aside><nav aria-label="反馈状态">{(['pending', 'done'] as const).map(state => <button key={state} aria-pressed={tab === state}
      onClick={() => { setTab(state); setSelected(undefined); }}>{state === 'pending' ? '待处理' : '已处理'} <span>{items.filter(item => item.state === state).length}</span></button>)}</nav>
      <div className="feedback-list">{visible.map(item => <button key={item.id} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
        <p>{item.content}</p><time dateTime={item.createdAt}>{date(item.createdAt)}</time></button>)}
        {!visible.length && <div className="feedback-empty"><Inbox size={25}/><p>{tab === 'pending' ? '暂无待处理反馈' : '暂无已处理反馈'}</p></div>}</div></aside>
      <section className="feedback-detail" aria-label="反馈详情">{current ? <>
        <button className="feedback-detail-back" onClick={() => setSelected(undefined)}><ArrowLeft size={16}/>返回列表</button>
        <div className="feedback-detail-heading"><time dateTime={current.createdAt}>{date(current.createdAt)}</time>
          <button className="feedback-primary" disabled={busy} onClick={() => void update(current)}><Check size={15}/>{current.state === 'pending' ? '标记已处理' : '移回待处理'}</button></div>
        <p className="feedback-content">{current.content}</p>
        {current.screenshot && <a href={'/api/feedback/admin/image?id=' + current.id} target="_blank" rel="noreferrer">
          {/* A private, authenticated image must bypass public image optimization and caching. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={'/api/feedback/admin/image?id=' + current.id} alt="用户反馈截图" className="feedback-screenshot"/>
        </a>}
        <dl><dt>联系方式</dt><dd>{current.contact || '未填写'}</dd><dt>页面</dt><dd>{current.page}</dd><dt>浏览器</dt><dd>{current.browser || '未知'}</dd><dt>版本</dt><dd>{current.release}</dd></dl>
      </> : <div className="feedback-empty"><Inbox size={28}/><p>选择一条反馈查看详情</p></div>}</section></div>
  </main>;
}
