import { forwardRef } from 'react';
import type { LucideProps } from 'lucide-react';

// Workspace glyphs are individually inked in a 24px grid. Keep native
// precision/status symbols and brand marks separate from this collection.
type Glyph = {
  line: string;
  fill?: string;
  ink?: string;
  hatch?: string;
  dots?: string;
};

const glyphs = {
  Blocks: {
    fill: 'M2.1 8.8L8.8 6L9.4 10L2.8 12.4ZM14.7 3.5L21.9 3L20.6 8.9L14.1 8ZM3 16L15.4 13.5L15.8 18.5L2 21.8Z',
    line: 'M2.6 6.5 Q5 6 8 6.1 Q9 6 9 7.2 L9.2 12.5 M2.3 7.1 Q2 13.4 2.4 20.5 Q2.4 21.7 3.5 21.7 Q10 21.2 15 21.4 Q16.2 21.5 16.2 20.3 L16.5 14.7 Q16.5 13.2 15.4 13.1 Q10.5 13 2.8 13.7 M9.2 13.1 Q8.9 17 9.4 21 M14.7 1.8 L21.2 2.6 Q22.3 2.8 21.9 4 L21.1 8.6 Q21 9.8 20 9.7 L14.4 8.9 Q13.1 8.6 13.4 7.6 L14.3 2.6',
    ink: 'M2.9 6.2 Q1.6 9.3 2.8 21.7 M1.7 21.1 Q8 22.4 16.6 20.7 M2 13 Q7.9 13.5 16.8 12.4 M14.3 1.2 L21 3.6 M12.7 8.7 L21.8 9.9',
    hatch: 'M3 10.8L7.5 6.5 M4.3 13.2L8.8 9.1 M3 18L7.5 14 M3.5 21.4L8.6 17.2 M9.8 17.2L14.7 13.5 M10.6 20.8L16 16.5 M14.3 6.3L18 2.8 M15.6 8.6L21.6 3.4 M19 9L21.3 6.9',
  },
  BookOpen: {
    fill: 'M2.5 7Q6 5 11.7 8L11.7 19Q7 16 2.6 18ZM13 7Q17 3.8 22 4.6L21.6 16Q16.7 15.7 12 19.6Z',
    line: 'M2.4 4.6 Q7.3 3 11.9 6.4 Q16.9 2.2 21.9 3.4 M22 3.8 Q21.4 10.6 21.7 17 Q21.8 18 20.8 17.8 Q16.6 17.3 12.1 20.9 Q8.3 17.6 2.7 18.5 Q1.8 18.7 1.9 17.6 Q2.3 11.6 2 5.4 M12 6.8 Q11.4 14.4 12.1 20.1',
    ink: 'M2.6 4.1 Q7.1 2.2 12.5 7.1 M11.4 6.4 Q11.3 14.1 12.6 20.6 M1.5 19.4 Q6.8 16.5 11.9 21.7 M12.5 19.6 Q17 15.9 22 17.2 M22.3 3.2 Q21 12.3 22.1 18.1',
    hatch: 'M2.5 9.6L7.9 5.1 M2.5 13L10.4 6.2 M2 16.7L11.6 8.8 M5 18L11.5 12.3 M8.5 18.7L11.4 16.3 M12.6 10.6L20.4 3.8 M12.5 14.4L21.3 7 M12.4 18.4L21.5 10.5 M16.5 18L21.4 14.2',
  },
  Cable: {
    line: 'M6.3 3.4L6.2 7.5M11.9 3.8L12 7.4M4.3 7.7Q8.5 7.3 13.9 7.7L13.5 10.8Q13.1 14.3 9.3 14.3Q5.2 14.1 4.9 10.8ZM9.3 14.5L9.3 17.8C9.3 21.1 17.8 22.5 18.4 17.3L18.7 13.4',
  },
  FolderOpen: {
    line: 'M2.6 18.9L2.8 5.8Q2.8 4.2 4.4 4.2L9.1 4.1L11.8 6.8L18.7 6.6Q20 6.7 20.1 8L20.3 10M2.8 18.9L5.7 10.8L21 10.3Q22.5 10.3 22 11.9L19.4 19.3Q19.1 20.2 17.8 20.5L4.5 20.6Q3.1 20.6 2.8 19.4',
    fill: 'M3.4 18.6L6.2 11.4L21.4 11L18.7 19.9L4.1 20.1Z',
  },
  LayoutGrid: {
    line: 'M3.1 3.9L9.9 3.5L10 10L3.4 10.4M3.1 3.9L3.4 10.4M13.8 3.6L20.8 3.8L20.4 10.3L13.6 10ZM3.4 14.1L10 13.8L10.3 20.3L3.3 20.7ZM13.8 14.2L20.6 13.8L20.7 20.2L13.5 20.4Z',
  },
  LibraryBig: {
    line: 'M4.2 20.4L4 4.8L8.1 4.3L8.3 20.5ZM8.4 7L12.7 6.9L12.9 20.3L8.5 20.5M14.4 6.1L18.1 5.1L22 19.2L18.1 20.5ZM4.4 8.2L7.8 8M15.5 9.3L18.4 8.5',
    fill: 'M4.6 5.2L7.7 4.8L7.9 20.5L4.7 20.4ZM15 6.5L17.7 5.4L21.6 19L18.3 19.9Z',
  },
  Network: {
    fill: 'M8.7 3.4Q11 2 15 2L15.4 5.5L8.8 7ZM3 17L8 16L8.3 20.5L2.8 21ZM15.9 17.3L21.7 15.9L22 19.9L16 21Z',
    line: 'M8.3 2.5 Q11.2 2.2 14.3 1.9 Q15.5 1.8 15.4 2.8 L15.7 6.4 Q15.7 7.5 14.6 7.6 L9.8 7.8 Q8.9 8 8.7 7 Q8.2 4.3 8.5 2.9 M11.8 8.3 Q12 9.8 11.9 11.6 M5.1 15.6 Q4.8 13.8 5.2 12.2 Q11.5 11.2 18 11.7 Q18.8 11.7 18.7 12.6 L18.9 15.5 M2.5 16.4 Q5 15.6 7.3 15.9 Q8.5 15.9 8.3 17.1 L8.5 20.8 Q8.4 21.7 7.6 21.7 L2.9 22 Q1.9 22 2 20.6 Q1.8 18.9 2.2 16.9 M15.9 16 Q18.2 15.5 21 15.7 Q22.1 15.7 21.9 16.8 L21.9 20.7 Q22 21.8 20.9 21.7 Q17.4 21.5 16.4 21.2 Q15.4 21.1 15.5 20.1 L15.8 16.4',
    ink: 'M9 3.4 Q11.2 2.2 15.9 1.5 M4.6 12.9 Q12.5 10.5 19.2 12.1 M1.65 21.2 Q4.2 22.2 8 21.9 M15.6 15.7 L21 15 M15.3 21.9 L22.3 21',
    hatch: 'M9.5 5L12.2 2.5 M11 7L15 3.1 M3 19L6 16.3 M5 21.3L8 18 M16.1 19.7L19.4 16.1 M18 21.4L21.5 17.5',
  },
  Palette: {
    fill: 'M2.2 11Q4.7 4 10 3Q3.4 10 9 15Q10.2 16.6 14.6 16.6L13.5 19.4L14.2 21.2Q3 22 2.2 11Z',
    line: 'M14.4 2.7 C8.4 .8 1.6 6 2 12.7 C2.1 19.2 8.6 23 13 21.6 Q15 20.9 13.8 19.2 C11.9 16.4 13.1 15.2 16.1 15.5 C22.1 16.1 23.2 11.3 20.7 7.1 Q18.7 3.8 15.4 3',
    ink: 'M8.8 3.1 Q2.2 4.4 2.5 14.2 M2.2 13.8 Q3 21.4 12.7 21 M14.8 2.2 Q22.2 4.8 21 12.2 M13.2 18.6 Q11 13.8 17.8 15.9',
    hatch: 'M2.9 12L5.3 9.9 M3.1 15.5L5.6 13.4 M4.1 18.1L7.6 15.3 M5.7 20.3L10.1 16.4 M8.7 21.3L12.4 18 M11.9 21.4L13.4 20',
    dots: 'M6.8 12.1l.1 -.4 M9.1 7.8l.3 -.25 M14.2 6.9l.35 .1 M17.3 10l.18 .3',
  },
  Sparkles: {
    line: 'M10 3Q10.8 9 16.9 10.5Q11.4 11 10 17.5Q8.8 11.7 3.1 10.7Q9 9.2 10 3ZM18.9 13.3Q19.5 16.6 22.3 17.2Q19.6 17.9 18.7 21.1Q18.3 18.1 15.2 17.3Q18.3 16.6 18.9 13.3ZM18.2 3.9L18.2 7.1M16.7 5.6L19.9 5.5',
    fill: 'M10 4.3Q11.2 9.2 15 10.5Q11 11.5 10.1 15.9Q8.6 11.3 4.3 10.7Q8.3 9.9 10 4.3Z',
  },
  Workflow: {
    fill: 'M2.5 5.2L9 2.4L10.2 7.8L3 10ZM14.5 15.7L21.6 14.4L21.4 19L14 21.7Z',
    line: 'M2.6 3.2 Q5.7 2 9.1 2.2 Q10.1 2.3 10.1 3.5 Q10.1 5.4 10.5 8.3 Q10.5 9.7 9.4 9.8 L4 10.3 Q2.6 10.5 2.5 9.3 Q2 5.5 2.4 3.9 M6.2 10.6 C5.7 16.6 8.8 18.8 13.6 17.8 M14.3 14.4 Q17.7 13.9 20.7 14.3 Q21.9 14.3 21.8 15.4 L21.5 20.6 Q21.4 21.9 20.3 21.8 L14.8 21.5 Q13.5 21.4 13.7 20 Q14.2 16.6 14 15',
    ink: 'M1.8 3 Q5.8 1.4 9.9 2.9 M2 10 Q6 11 10 9 M5.5 11.7 Q5.2 19.8 13 17 M13.2 14.1 L21.3 15 M14 22 L21.9 21.3',
    hatch: 'M2.7 6.8L7.9 2.6 M4.2 9.5L10 4.3 M8 9.5L10 7.4 M14 17L17.2 14.3 M14.1 20.8L20.8 14.6 M17.6 21.7L21 18.2',
  },
} satisfies Record<string, Glyph>;

function createSketchIcon(name: keyof typeof glyphs) {
  const glyph: Glyph = glyphs[name];
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function SketchGlyph(
    { size = 24, strokeWidth = 1.75, absoluteStrokeWidth, className, children, ...props }, ref
  ) {
    const px = typeof size === 'number' ? size : Number(size);
    const width = absoluteStrokeWidth && px > 0 ? Number(strokeWidth) * 24 / px : strokeWidth;
    return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden={props['aria-label'] || props['aria-labelledby'] ? undefined : true} focusable="false"
      className={className ? 'sketch-icon ' + className : 'sketch-icon'} data-sketch-icon={name} {...props}>
      <g>
        {glyph.fill && <path d={glyph.fill} fill="currentColor" fillOpacity={0.11} stroke="none"/>}
        {glyph.hatch && <path d={glyph.hatch} strokeWidth={0.86} opacity={0.26}/>}
        {glyph.ink && <path d={glyph.ink} strokeWidth={0.66} opacity={0.56}/>}
        <path d={glyph.line}/>
        {glyph.dots && <path d={glyph.dots} strokeWidth={2.4}/>}
      </g>
      {children}
    </svg>;
  });
  Icon.displayName = `Sketch${name}`;
  return Icon;
}

export const Blocks = createSketchIcon('Blocks');
export const BookOpen = createSketchIcon('BookOpen');
export const Cable = createSketchIcon('Cable');
export const FolderOpen = createSketchIcon('FolderOpen');
export const LayoutGrid = createSketchIcon('LayoutGrid');
export const LibraryBig = createSketchIcon('LibraryBig');
export const Network = createSketchIcon('Network');
export const Palette = createSketchIcon('Palette');
export const Sparkles = createSketchIcon('Sparkles');
export const Workflow = createSketchIcon('Workflow');
