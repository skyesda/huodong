import type { PointItem, PriceItem, Project, StyleKey, Venue } from '../types';
import { MAX_POINTS, styleMeta, uid } from '../lib/constants';
import { aabbOfPoint, obbOverlap, pointToOBB, polygonBounds, validateLayout } from '../lib/geometry';
import { elevation } from '../lib/footprint';
import { onStage } from '../lib/layoutTemplates';
import { roundTo } from '../lib/money';

type Preset = [icon: string, name: string, w: number, d: number, h: number, zone: string];
const catalog: Record<string, Preset> = {
  'M-STAGE-01': ['stage', '主舞台', 8, 3, 0.4, '主舞台区'],
  'M-STAGE-02': ['stage', '雷亚架舞台', 10, 4, 0.6, '主舞台区'],
  'M-STAGE-03': ['step', '舞台台阶', 1, 0.4, 0.4, '主舞台区'],
  'M-PODIUM-01': ['lectern', '致辞台', 0.85, 0.55, 1.45, '主舞台区'],
  'M-BACK-01': ['backdrop', '主背景板', 8, 0.3, 4.5, '主舞台区'],
  'M-BACK-02': ['backdrop', '户外背景板', 10, 0.3, 5, '主舞台区'],
  'M-BACK-03': ['backdrop', 'LED 主屏', 6, 0.2, 3, '主舞台区'],
  'M-TRUSS-01': ['truss', '灯光桁架', 8, 0.3, 0.5, '主舞台区'],
  'M-ARCH-01': ['arch', '迎宾拱门', 4, 0.4, 2.6, '入口区'],
  'M-DESK-01': ['desk', '签到台', 1.8, 0.6, 0.75, '签到区'],
  'M-DESK-02': ['desk', '贵宾签到台', 2.4, 0.7, 0.8, '签到区'],
  'M-SIGN-01': ['sign', '指引立牌', 0.6, 0.35, 1.8, '动线指引区'],
  'M-SIGN-02': ['sign', '迎宾水牌', 0.6, 0.35, 1.6, '入口区'],
  'M-SIGN-03': ['panel', '端景造型', 2.4, 0.4, 2.2, '合影区'],
  'M-FLOWER-01': ['flower', '舞台花艺', 1.5, 0.6, 1, '主舞台区'],
  'M-FLOWER-02': ['flower', '签到花艺', 0.8, 0.5, 1.1, '签到区'],
  'M-FLOWER-03': ['balloon', '气球花柱', 0.5, 0.5, 2.4, '动线指引区'],
  'M-CHAIR-01': ['chair', '贵宾椅', 0.5, 0.5, 0.8, '嘉宾席区'],
  'M-TABLE-01': ['table', '长条桌', 1.8, 0.6, 0.75, '嘉宾席区'],
  'M-BOOTH-01': ['booth', '市集摊位', 3, 3, 2.6, '市集摊位区'],
  'M-TENT-01': ['booth', '遮阳篷', 3, 3, 2.6, '签到区'],
  'M-LIGHT-01': ['light', '帕灯', 0.55, 0.55, 2.3, '主舞台区'],
  'M-LIGHT-02': ['light', '光束灯', 0.4, 0.3, 0.45, '主舞台区'],
  'M-TEXT-01': ['panel', '主题立体字', 0.6, 0.2, 0.6, '合影区'],
  'M-FENCE-01': ['rail', '铁马护栏', 2, 0.4, 1, '动线指引区'],
  'M-PRINT-01': ['sign', '导视板', 0.6, 0.15, 0.9, '动线指引区'],
  'M-SOFA-01': ['sofa', '嘉宾沙发', 0.9, 0.8, 0.75, '嘉宾席区'],
  'M-CARPET-01': ['carpet', '舞台地毯', 5, 2, 0.02, '主舞台区'],
  'M-FLOOR-01': ['carpet', '引导地贴', 1, 0.8, 0.01, '动线指引区'],
};
export const finishes = ['哑光', '金属', '木纹', '织物', '亮漆'] as const;
export const kind = (p: PointItem) =>
  p.modelId
    ? 'custom'
    : p.icon === 'upright' && p.materialSku === 'M-TRUSS-01'
      ? 'upright'
      : (catalog[p.materialSku]?.[0] ?? p.icon);
export const labelOf = (item: PriceItem) => catalog[item.sku]?.[1] ?? item.name;
export const beam = (p: PointItem) => p.light ?? { power: 75, tilt: 30, spread: 24 };
export function colorOf(p: PointItem, style: StyleKey) {
  const [main, accent, pale] = styleMeta(style).palette;
  const colors: Record<string, string> = {
    chair: pale,
    table: pale,
    sofa: pale,
    flower: accent,
    balloon: accent,
    rail: '#81899a',
    light: style === 'tech' ? '#89ddff' : '#ffe29e',
    truss: '#475368',
    upright: '#475368',
    booth: main,
  };
  return p.color ?? colors[kind(p)] ?? main;
}

export function newPoint(
  item: PriceItem,
  project: Project,
  qty = 1,
  copy?: PointItem,
  custom?: Partial<PointItem>
): PointItem {
  if (project.points.length >= MAX_POINTS) throw new Error('已达到点位上限');
  const [icon, name, w, d, h, zone] = catalog[item.sku] ?? ['other', item.name, 1, 1, 1, '展示区'];
  const p: PointItem = {
    icon,
    name,
    zone,
    spec: { w, d, h },
    materialSku: item.sku,
    rotation: 0,
    x: 0,
    y: 0,
    qty,
    ...(item.sku === 'M-LIGHT-02' ? { elevation: 3.55 } : {}),
    ...copy,
    ...custom,
    rigId: undefined,
    id: uid('pt'),
    zOrder: project.points.length,
    source: '3D 布置',
  };
  const base = p.name.replace(/ #\d+$/, '');
  let index = 2;
  while (project.points.some((pt) => pt.name === p.name)) p.name = base + ' #' + index++;
  if (!copy && !custom && icon === 'lectern' && qty === 1) {
    const stage = project.points.find((pt) => kind(pt) === 'stage' && pt.spec.w >= 3 && pt.spec.d >= 1.4);
    if (stage && !project.points.some((c) => c.rigId === stage.id && kind(c) === 'lectern')) return onStage(stage, p);
  }
  // 优先选择离已有组件或场地中心近的可用位置。
  const { minX, minY, maxX, maxY } = polygonBounds(project.venue.boundary);
  const x0 = copy?.x ?? (custom?.modelId ? minX + (maxX - minX) * 0.16 : (minX + maxX) / 2);
  const y0 = copy?.y ?? (custom?.modelId ? minY + (maxY - minY) * 0.58 : (minY + maxY) / 2);
  const boxes = project.points.map((pt) => pointToOBB(pt));
  const step = Math.max(0.3, (maxX - minX) / 36, (maxY - minY) / 36);
  const positions: number[][] = [];
  for (let i = -36; i <= 36; i++) for (let j = -36; j <= 36; j++) positions.push([i, j]);
  positions.sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d);
  for (const [i, j] of positions) {
    p.x = roundTo(x0 + i * step, 2);
    p.y = roundTo(y0 + j * step, 2);
    const a = aabbOfPoint(p);
    if (a.minX < minX || a.minY < minY || a.maxX > maxX || a.maxY > maxY) continue;
    if (validateLayout([p], project.venue).length) continue;
    const box = pointToOBB(p);
    if (!boxes.some((b) => obbOverlap(b, box))) return p;
  }
  p.x = roundTo(x0, 2);
  p.y = roundTo(y0, 2);
  return p;
}

export type SceneData = {
  models?: Record<string, string>;
  venue: Pick<Venue, 'boundary' | 'walls' | 'doors' | 'aisles' | 'room'>;
  photo?: { fit: Omit<import('../types').PhotoFit, 'assetId' | 'share'>; url: string };
  points: PointItem[];
  title: string;
  style: StyleKey;
  outdoor: boolean;
  night: boolean;
};
// 分享时只取渲染输入，不包含客户需求、价格、素材、设置或历史方案。
export function sceneData(project: Project): SceneData {
  const { boundary, walls, doors, aisles } = project.venue;
  const points = project.points.map(
    ({ id, rigId, name, icon, spec, materialSku, x, y, rotation, qty, finish, color, light, elevation, modelId }) => ({
      modelId,
      id,
      rigId,
      name,
      icon,
      spec,
      materialSku,
      x,
      y,
      rotation,
      qty,
      finish,
      color,
      light,
      elevation,
      zone: '',
      source: '',
      zOrder: 0,
    })
  );
  return {
    venue: { boundary, walls, doors, aisles, room: project.venue.room },
    points,
    title: project.plan?.themeTitle ?? '活动布置',
    style: project.brief.style,
    outdoor: project.brief.venueType === 'outdoor',
    night: !!project.night,
  };
}

export type Mode = 'move' | 'rotate' | 'scale' | 'lift' | 'orbit';

/** 从旧桁架局部坐标求新位置，保留单独调整过的灯位偏移。 */
export function mountedPoint(p: PointItem, from: PointItem, to: PointItem): PointItem {
  const a = (from.rotation * Math.PI) / 180,
    b = (to.rotation * Math.PI) / 180;
  const dx = p.x - from.x,
    dy = p.y - from.y;
  const x = ((dx * Math.cos(a) + dy * Math.sin(a)) * to.spec.w) / from.spec.w;
  const isStage = kind(from) === 'stage';
  const y = (-dx * Math.sin(a) + dy * Math.cos(a)) * (isStage ? to.spec.d / from.spec.d : 1);
  const rise = elevation(to) - elevation(from) + (isStage ? to.spec.h - from.spec.h : 0);
  return {
    ...p,
    x: roundTo(to.x + x * Math.cos(b) - y * Math.sin(b), 3),
    y: roundTo(to.y + x * Math.sin(b) + y * Math.cos(b), 3),
    rotation: roundTo((p.rotation + to.rotation - from.rotation) % 360, 3),
    ...(kind(p) === 'upright'
      ? { spec: { ...p.spec, h: Math.max(0.01, roundTo(p.spec.h + rise, 2)) } }
      : { elevation: Math.max(0, roundTo(elevation(p) + rise, 2)) }),
  };
}

export function followRig(before: PointItem[], next: PointItem[]) {
  for (const from of before.filter((p) => kind(p) === 'truss' || kind(p) === 'stage')) {
    const to = next.find((p) => p.id === from.id);
    if (!to || kind(to) !== kind(from)) {
      for (const child of next.filter((c) => c.rigId === from.id && kind(c) === 'lectern')) {
        child.rigId = undefined;
        child.elevation = 0;
      }
      continue;
    }
    if (
      from.x === to.x &&
      from.y === to.y &&
      from.rotation === to.rotation &&
      from.spec.w === to.spec.w &&
      from.spec.d === to.spec.d &&
      from.spec.h === to.spec.h &&
      elevation(from) === elevation(to)
    )
      continue;
    for (const p of next.filter((p) => p.rigId === from.id)) {
      const prev = before.find((old) => old.id === p.id);
      if (prev && JSON.stringify(prev) === JSON.stringify(p)) Object.assign(p, mountedPoint(p, from, to));
    }
  }
}
export function transformPoint(p: PointItem, mode: Mode, dx: number, dy: number, snap: boolean): PointItem {
  const step = (n: number, v: number) => roundTo(snap ? Math.round(n / v) * v : n, 3);
  if (mode === 'move') return { ...p, x: step(p.x + dx, 0.1), y: step(p.y + dy, 0.1) };
  if (mode === 'lift') return { ...p, elevation: Math.max(0, Math.min(60, step(elevation(p) + dy, 0.1))) };
  if (mode === 'rotate') return { ...p, rotation: step(p.rotation + dx, 15) % 360 };
  if (mode === 'scale') {
    const { w, d, h } = p.spec;
    const factor = Math.max(0.01 / Math.min(w, d, h), Math.min(100 / Math.max(w, d, h), step(Math.exp(dx / 160), 0.1)));
    return { ...p, spec: { w: roundTo(w * factor, 2), d: roundTo(d * factor, 2), h: roundTo(h * factor, 2) } };
  }
  return p;
}
