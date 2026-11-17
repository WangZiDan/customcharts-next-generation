// 「一键整理」：按连线的方向把流程里的对象排成一层一层的。纯函数，不依赖界面。

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
}

export interface LayoutResult {
  pos: Map<string, { x: number; y: number }>;
  /** 往回指的连线（流程里的回路），画的时候要绕着走 */
  back: Set<string>;
}

const snap = (n: number) => Math.round(n / 4) * 4;

export function layoutFlow(nodes: LayoutNode[], edges: LayoutEdge[], dir: 'LR' | 'TB', layerGap = 72, nodeGap = 28): LayoutResult {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lr = dir === 'LR';
  /** 沿流程方向的坐标 / 垂直于流程方向的坐标 */
  const main = (n: LayoutNode) => (lr ? n.x : n.y);
  const cross = (n: LayoutNode) => (lr ? n.y : n.x);
  const mainSize = (n: LayoutNode) => (lr ? n.w : n.h);
  const crossSize = (n: LayoutNode) => (lr ? n.h : n.w);

  const out = new Map<string, LayoutEdge[]>();
  for (const n of nodes) out.set(n.id, []);
  const seen = new Set<string>();
  const usable: LayoutEdge[] = [];
  for (const e of edges) {
    const k = `${e.from}>${e.to}`;
    if (e.from === e.to || !byId.has(e.from) || !byId.has(e.to) || seen.has(k)) continue;
    seen.add(k);
    usable.push(e);
    out.get(e.from)!.push(e);
  }

  // 找出回路里往回指的那条线：按原来的位置从前往后深度优先走一遍
  const order = [...nodes].sort((a, b) => main(a) - main(b) || cross(a) - cross(b));
  const state = new Map<string, 0 | 1 | 2>();
  const back = new Set<string>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const e of out.get(id)!) {
      const st = state.get(e.to) ?? 0;
      if (st === 1) back.add(e.id);
      else if (st === 0) visit(e.to);
    }
    state.set(id, 2);
  };
  // 先从没有上游的对象出发，剩下的（整圈都是回路）再按位置补上
  const hasIn = new Set(usable.map((e) => e.to));
  for (const n of order) if (!hasIn.has(n.id) && !state.get(n.id)) visit(n.id);
  for (const n of order) if (!state.get(n.id)) visit(n.id);

  const forward = usable.filter((e) => !back.has(e.id));
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const n of nodes) {
    preds.set(n.id, []);
    succs.set(n.id, []);
  }
  for (const e of forward) {
    preds.get(e.to)!.push(e.from);
    succs.get(e.from)!.push(e.to);
  }

  // 分层：每个对象排在它所有上游的后面一层
  const layer = new Map<string, number>();
  const indeg = new Map(nodes.map((n) => [n.id, preds.get(n.id)!.length]));
  const queue = order.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  for (const id of queue) layer.set(id, 0);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    for (const to of succs.get(id)!) {
      layer.set(to, Math.max(layer.get(to) ?? 0, layer.get(id)! + 1));
      indeg.set(to, indeg.get(to)! - 1);
      if (indeg.get(to) === 0) queue.push(to);
    }
  }
  for (const n of nodes) if (!layer.has(n.id)) layer.set(n.id, 0);

  const layers: string[][] = [];
  for (const n of [...nodes].sort((a, b) => cross(a) - cross(b) || main(a) - main(b))) {
    (layers[layer.get(n.id)!] ??= []).push(n.id);
  }
  for (let i = 0; i < layers.length; i++) layers[i] ??= [];

  // 同一层里的先后：按相邻层里相连对象的平均位置来排，减少连线交叉
  const indexOf = new Map<string, number>();
  const reindex = () => layers.forEach((l) => l.forEach((id, i) => indexOf.set(id, i)));
  reindex();
  const sweep = (li: number, neighbors: Map<string, string[]>) => {
    const l = layers[li]!;
    const score = new Map(
      l.map((id, i) => {
        const ns = neighbors.get(id)!.filter((x) => layer.get(x) !== layer.get(id));
        return [id, ns.length ? ns.reduce((s, x) => s + indexOf.get(x)!, 0) / ns.length : i] as const;
      }),
    );
    l.sort((a, b) => score.get(a)! - score.get(b)! || indexOf.get(a)! - indexOf.get(b)!);
    reindex();
  };
  for (let round = 0; round < 4; round++) {
    for (let i = 1; i < layers.length; i++) sweep(i, preds);
    for (let i = layers.length - 2; i >= 0; i--) sweep(i, succs);
  }

  // 垂直于流程方向的位置：让每个对象尽量和它相连的对象对齐，一条主线才能走成直线
  const at = new Map<string, number>();
  for (const l of layers) {
    let c = 0;
    for (const id of l) {
      at.set(id, c);
      c += crossSize(byId.get(id)!) + nodeGap;
    }
  }
  const centerOf = (id: string) => at.get(id)! + crossSize(byId.get(id)!) / 2;
  const settle = (li: number, neighbors: Map<string, string[]>) => {
    const l = layers[li]!;
    if (!l.length) return;
    // 每个对象想去的位置：相邻层里和它相连的对象的中线
    const want = l.map((id) => {
      const ns = neighbors.get(id)!.filter((x) => layer.get(x) !== layer.get(id));
      return ns.length ? ns.reduce((sum, x) => sum + centerOf(x), 0) / ns.length - crossSize(byId.get(id)!) / 2 : at.get(id)!;
    });
    // 按顺序放下去，挤在一起的往后推
    const got: number[] = [];
    l.forEach((id, i) => {
      const min = i ? got[i - 1]! + crossSize(byId.get(l[i - 1]!)!) + nodeGap : -Infinity;
      got.push(Math.max(want[i]!, min));
    });
    // 往后推造成的偏差，前后各分担一半：分叉出来的两个对象就会一上一下对称地排在上游两侧
    const drift = got.reduce((sum, g, i) => sum + (g - want[i]!), 0) / l.length;
    l.forEach((id, i) => at.set(id, got[i]! - drift));
  };
  for (let round = 0; round < 3; round++) {
    for (let i = 1; i < layers.length; i++) settle(i, preds);
    for (let i = layers.length - 2; i >= 0; i--) settle(i, succs);
  }
  for (let i = 1; i < layers.length; i++) settle(i, preds);

  // 定坐标：整块的左上角保持在原来的位置
  const originMain = Math.min(...nodes.map(main));
  const originCross = Math.min(...nodes.map(cross));
  const minCross = Math.min(...nodes.map((n) => at.get(n.id)!));
  const pos = new Map<string, { x: number; y: number }>();
  let m0 = originMain;
  for (const l of layers) {
    if (!l.length) continue;
    const thick = Math.max(...l.map((id) => mainSize(byId.get(id)!)));
    for (const id of l) {
      const n = byId.get(id)!;
      const m = m0 + (thick - mainSize(n)) / 2;
      const c = originCross + at.get(id)! - minCross;
      pos.set(id, lr ? { x: snap(m), y: snap(c) } : { x: snap(c), y: snap(m) });
    }
    m0 += thick + layerGap;
  }
  return { pos, back };
}
