import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { GuideBlock } from './contentTypes';

export default function GuideBlocks({ blocks, title }: { blocks: GuideBlock[]; title: string }) {
  return blocks.map((block, index) => {
    switch (block.type) {
      case 'paragraph': return <p key={index}>{block.text}</p>;
      case 'heading': return <h3 key={index}>{block.text}</h3>;
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul';
        return <List key={index}>{block.items.map(item => <li key={item}>{item}</li>)}</List>;
      }
      case 'note': return <aside className="docs-note" key={index}><h3>{block.title}</h3><p>{block.text}</p></aside>;
      case 'links': return <div className="docs-related" key={index}>{block.items.map(item =>
        <Link className="workbench-button is-outline" href={item.href} key={item.href}>{item.label}<ArrowUpRight size={14} aria-hidden="true"/></Link>)}</div>;
      case 'table': return <div className="docs-table-wrap" role="region" aria-label={title} tabIndex={0} key={index}>
        <table>
          <thead><tr>{block.headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
          <tbody>{block.rows.map(row => <tr key={row[0]}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
        </table>
      </div>;
    }
  });
}
