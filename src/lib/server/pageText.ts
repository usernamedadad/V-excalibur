import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { boundedReference } from './documentText';

/** No scripts, navigation, remote resources or HTML are passed to the model/UI. */
export function extractPageText(html: string): string {
  const {document} = parseHTML(/<html[\s>]/i.test(html) ? html : `<html><body>${html}</body></html>`);
  document.querySelectorAll('script,style,noscript,svg,nav,footer,header,form').forEach(node => node.remove());
  document.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,tr,td,section').forEach(node => node.appendChild(document.createTextNode(' ')));
  const article = new Readability(document.cloneNode(true) as unknown as Document, {charThreshold: 80}).parse();
  const main = document.querySelector('main,article,[role="main"]') || document.body;
  const text = article?.textContent?.trim() || main?.textContent || '';
  return boundedReference(text.replace(/\s+/g, ' ').trim());
}
