export function cloneMermaidSvg(source: SVGSVGElement) {
  const clone = source.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll("[data-flow-preview]").forEach(element => {
    element.classList.remove("flow-preview-path");
    element.removeAttribute("data-flow-preview");
    element.removeAttribute("data-flow-reverse");
  });
  return clone;
}

/** Replace HTML-only labels in the export copy; browser canvas rejects foreignObject SVGs. */
export function mermaidRasterSvg(source: SVGSVGElement) {
  const clone = cloneMermaidSvg(source);
  const width=source.viewBox.baseVal.width || Number(source.getAttribute('width')) || source.getBoundingClientRect().width;
  const height=source.viewBox.baseVal.height || Number(source.getAttribute('height')) || source.getBoundingClientRect().height;
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  if(!source.hasAttribute('viewBox')) clone.setAttribute('viewBox',`0 0 ${width} ${height}`);
  const labels = source.querySelectorAll("foreignObject");
  clone.querySelectorAll("foreignObject").forEach((foreign, index) => {
    const original = labels[index];
    const label = original.querySelector<HTMLElement>(".nodeLabel,.edgeLabel,div") || original;
    const style = getComputedStyle(label);
    const content = (label as HTMLElement).innerText || label.textContent || "";
    const lines = content.trim().split(/\n/);
    const x = Number(foreign.getAttribute("x") || 0);
    const y = Number(foreign.getAttribute("y") || 0);
    const width = Number(foreign.getAttribute("width") || 0);
    const height = Number(foreign.getAttribute("height") || 0);
    const fontSize = parseFloat(style.fontSize) || 16;
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.5;
    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", String(x + width / 2));
    text.setAttribute("y", String(y + height / 2 - (lines.length - 1) * lineHeight / 2));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute("fill", style.color || "#333");
    text.setAttribute("font-family", style.fontFamily);
    text.setAttribute("font-size", String(fontSize));
    text.setAttribute("font-weight", style.fontWeight);
    lines.forEach((line, lineIndex) => {
      const span = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      span.setAttribute("x", String(x + width / 2));
      span.setAttribute("dy", String(lineIndex ? lineHeight : 0));
      span.textContent = line;
      text.appendChild(span);
    });
    foreign.replaceWith(text);
  });
  return clone;
}
