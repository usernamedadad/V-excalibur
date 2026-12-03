// Project-authored native outlines. Order is persistent: append new subjects,
// never reorder existing indices, because saved scenes reference these IDs.
export const genericSubjects = [
  ['Shopping cart', '购物车'], ['Shopping bag', '购物袋'], ['Order receipt', '订单单据'],
  ['Wallet', '钱包'], ['Warehouse', '仓库'], ['Application window', '应用窗口'],
  ['Request router', '请求路由'],
];

export function genericIllustrationPack() {
  const libraryItems = genericSubjects.map(([name], index) => {
    const elements = [], group = `generic-${index}`;
    const add = (type, x, y, width, height, extra = {}) => {
      const ordinal = elements.length;
      elements.push({ type, id: `${group}-${ordinal}`, x, y, width, height,
        angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
        strokeWidth: 1.5, strokeStyle: 'solid', roughness: 0.6, opacity: 100,
        seed: 10931 + index * 101 + ordinal, version: 1, versionNonce: 1,
        isDeleted: false, groupIds: [group], frameId: null, roundness: null,
        boundElements: null, updated: 0, link: null, locked: false, ...extra });
    };
    const rect = (x, y, w, h, rounded = true) => add('rectangle', x, y, w, h,
      { roundness: rounded ? { type: 3 } : null });
    const circle = (x, y, diameter) => add('ellipse', x, y, diameter, diameter);
    const line = (points, rounded = false) => {
      const [x, y] = points[0];
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      add('line', x, y, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys),
        { points: points.map(([a, b]) => [a - x, b - y]),
          roundness: rounded ? { type: 2 } : null, startBinding: null, endBinding: null,
          startArrowhead: null, endArrowhead: null, lastCommittedPoint: null });
    };
    if (index === 0) {
      line([[7, 16], [20, 16], [33, 63], [77, 63]]);
      line([[24, 29], [88, 29], [80, 52], [30, 52], [24, 29]]);
      circle(32, 72, 9); circle(70, 72, 9);
    } else if (index === 1) {
      rect(18, 31, 60, 56);
      line([[34, 36], [34, 21], [48, 12], [62, 21], [62, 36]], true);
    } else if (index === 2) {
      line([[23, 10], [73, 10], [73, 87], [63, 80], [53, 87], [43, 80], [33, 87], [23, 80], [23, 10]]);
      line([[34, 30], [62, 30]]); line([[34, 43], [62, 43]]);
      line([[34, 56], [62, 56]]); line([[34, 69], [49, 69]]);
    } else if (index === 3) {
      rect(12, 24, 73, 55);
      line([[16, 24], [21, 14], [69, 14], [75, 24]]);
      line([[12, 38], [85, 38]]); rect(61, 47, 27, 20);
      circle(68, 54, 6);
    } else if (index === 4) {
      line([[7, 35], [48, 10], [89, 35]]);
      line([[15, 31], [15, 85], [81, 85], [81, 31]]);
      rect(33, 45, 30, 40, false);
      line([[35, 55], [61, 55]]); line([[35, 65], [61, 65]]);
    } else if (index === 5) {
      rect(27, 12, 60, 55); rect(9, 30, 60, 55);
      line([[9, 44], [69, 44]]); circle(16, 35, 3); circle(24, 35, 3);
      line([[24, 57], [18, 63], [24, 69]]); line([[50, 57], [56, 63], [50, 69]]);
      line([[41, 54], [34, 73]]);
    } else {
      rect(6, 35, 22, 26); rect(66, 8, 24, 20); rect(66, 38, 24, 20); rect(66, 68, 24, 20);
      line([[28, 48], [47, 48]]); line([[47, 18], [47, 78]]);
      for (const y of [18, 48, 78]) {
        line([[47, y], [65, y]]); line([[59, y - 4], [65, y], [59, y + 4]]);
      }
    }
    return { id: `lib-generic-illustrations-${index}`, name, status: 'unpublished', created: 0, elements };
  });
  return { type: 'excalidrawlib', version: 2, source: 'V-excalibur', libraryItems };
}

export function appendGenericIllustrations(manifest) {
  const id = 'generic-illustrations';
  if (manifest.packs.some(pack => pack.id === id)) throw Error('Generic pack already present');
  const data = genericIllustrationPack();
  manifest.packs.push({ id, name: '通用手绘图案', url: `/libraries/${id}.excalidrawlib`,
    source: 'Project-authored editable primitives', authors: [{ name: 'V-excalibur', github: '', twitter: '', url: '' }],
    seedVersion: 4, downloads: 0, downloadsCheckedAt: '' });
  data.libraryItems.forEach((item, itemIndex) => {
    const xs = item.elements.flatMap(e => 'points' in e ? e.points.map(p => p[0] + e.x) : [e.x, e.x + e.width]);
    const ys = item.elements.flatMap(e => 'points' in e ? e.points.map(p => p[1] + e.y) : [e.y, e.y + e.height]);
    manifest.items.push({ id: item.id, packId: id, itemIndex, name: item.name,
      width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
  });
  return data;
}
