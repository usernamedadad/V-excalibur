export type BlockColorBounds = { x: number; y: number; width: number; height: number };
export type BlockColor = { index: number; pale: boolean };

/** Use repeated visual columns, never cell text or generated IDs, as the color key.
 * Negative indices identify neutral row headings and spanning annotations. */
export function planMermaidBlockColors(boxes: BlockColorBounds[]): BlockColor[] {
  const colors = boxes.map(() => ({ index: 0, pale: false }));
  const cells = boxes.map((box, index) => ({ box, index, centerY: box.y + box.height / 2 }))
    .filter(({ box }) => box.width > 0 && box.height > 0);
  const rows: typeof cells[] = [];
  for (const cell of [...cells].sort((a, b) => a.centerY - b.centerY)) {
    const row = rows.find(row => Math.abs(row[0].centerY - cell.centerY) <= Math.max(1, cell.box.height * .1));
    if (row) row.push(cell); else rows.push([cell]);
  }
  const anchor = [...rows].sort((a, b) => b.length - a.length)[0];
  if (!anchor || anchor.length < 2 || rows.filter(row => row.length === anchor.length).length < 2) return colors;
  const columns = [...anchor].sort((a, b) => a.box.x - b.box.x).map(({ box }) => box.x + box.width / 2);
  const firstRow = rows.find(row => row.length > 1)!;
  for (const cell of cells) {
    const { box, index } = cell;
    const covered = columns.flatMap((center, column) => center >= box.x - 1 && center <= box.x + box.width + 1 ? [column] : []);
    if (covered.length !== 1) { colors[index] = { index: -1, pale: true }; continue; }
    const column = covered[0];
    const neutral = columns.length >= 3 && column === 0;
    colors[index] = { index: neutral ? -1 : column - (columns.length >= 3 ? 1 : 0),
      pale: neutral || !firstRow.includes(cell) };
  }
  return colors;
}
