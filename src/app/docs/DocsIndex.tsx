"use client";

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { guideSections } from '../help/content';

type Topics = ReturnType<typeof guideSections>;

export default function DocsIndex({ sections, en }: { sections: Topics; en: boolean }) {
  const [active, setActive] = useState('overview');
  const ids = sections.map(section => section.id).join(',');
  useEffect(() => {
    const elements = ids.split(',').map(id => document.getElementById(id)).filter((element): element is HTMLElement => Boolean(element));
    const observer = new IntersectionObserver(() => {
      const current = elements.find(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.top <= 150 && bounds.bottom > 150;
      });
      if (current) setActive(current.id);
    }, { rootMargin: '-80px 0px -65% 0px', threshold: [0, .1, .5] });
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [ids]);
  const groups = en ? ['Start here', 'Draw and organize', 'Settings and delivery'] : ['开始使用', '绘图与资料', '设置与交付'];
  const links = groups.map((label, group) => <div className="docs-index-group" key={label}>
    <p>{label}</p>
    {sections.filter(section => section.group === group).map(section => <a key={section.id} href={`#${section.id}`}
      aria-current={active === section.id ? 'location' : undefined} onClick={() => setActive(section.id)}>{section.title}</a>)}
  </div>);
  return <>
    <nav className="docs-index docs-index-desktop" aria-label={en ? 'User guide contents' : '使用指南目录'}>{links}</nav>
    <details className="docs-index-mobile">
      <summary>{en ? 'Guide contents' : '使用指南目录'}<ChevronDown size={16} aria-hidden="true"/></summary>
      <nav aria-label={en ? 'Mobile guide contents' : '移动端指南目录'}>{links}</nav>
    </details>
  </>;
}
