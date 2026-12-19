import type { AisleSeg, DoorSeg, PointItem, Project, StyleKey, Venue, WallRect } from '../types';
import { polygonBounds } from './geometry';
import { roundTo } from './money';
import { uid } from './constants';

export interface TplPoint {
  key: string;
  name: string;
  zone: string;
  icon: string;
  sku: string;
  w: number;
  d: number;
  h: number;
  x: number;
  y: number;
  qty: number;
  rotation?: number;
}

export interface LayoutTemplate {
  key: string;
  label: string;
  desc: string;
  eventHint: string;
  venueType: 'indoor' | 'outdoor';
  refW: number;
  refH: number;
  points: TplPoint[];
  walls: Array<{ x: number; y: number; w: number; d: number }>;
  doors: Array<{ x: number; y: number; w: number; angleDeg: number }>;
  aisles: Array<{ x1: number; y1: number; x2: number; y2: number; widthM: number }>;
}

const TPL_OPENING_INDOOR: LayoutTemplate = {
  key: 'opening_indoor',
  label: '开幕式 · 室内会场',
  desc: '主舞台居中对称，签到区与入口分离，中央主通道 1.6m，适合 80–200 人室内开幕式',
  eventHint: '开幕式 / 启动会 / 发布会（室内）',
  venueType: 'indoor',
  refW: 18,
  refH: 12,
  points: [
    {
      key: 'stage',
      name: '主舞台',
      zone: '主舞台区',
      icon: 'stage',
      sku: 'M-STAGE-01',
      w: 8,
      d: 3,
      h: 0.4,
      x: 9,
      y: 2.4,
      qty: 1,
    },
    {
      key: 'backdrop',
      name: '主背景板',
      zone: '主舞台区',
      icon: 'backdrop',
      sku: 'M-BACK-01',
      w: 8,
      d: 0.3,
      h: 4.5,
      x: 9,
      y: 0.75,
      qty: 1,
    },
    {
      key: 'flowerL',
      name: '舞台花艺台（左）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 3.2,
      y: 4.3,
      qty: 1,
    },
    {
      key: 'flowerR',
      name: '舞台花艺台（右）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 14.8,
      y: 4.3,
      qty: 1,
    },
    {
      key: 'step',
      name: '舞台台阶',
      zone: '主舞台区',
      icon: 'other',
      sku: 'M-STAGE-03',
      w: 1,
      d: 0.4,
      h: 0.4,
      x: 9,
      y: 4.1,
      qty: 1,
    },
    {
      key: 'truss',
      name: '灯光桁架',
      zone: '主舞台区',
      icon: 'other',
      sku: 'M-TRUSS-01',
      w: 10,
      d: 0.3,
      h: 0.5,
      x: 9,
      y: 4.75,
      qty: 1,
    },
    {
      key: 'desk',
      name: '签到台',
      zone: '签到区',
      icon: 'desk',
      sku: 'M-DESK-01',
      w: 1.8,
      d: 0.6,
      h: 0.75,
      x: 2.4,
      y: 9.4,
      qty: 1,
    },
    {
      key: 'deskFlower',
      name: '签到花艺',
      zone: '签到区',
      icon: 'flower',
      sku: 'M-FLOWER-02',
      w: 0.8,
      d: 0.5,
      h: 1.1,
      x: 3.85,
      y: 9.4,
      qty: 1,
    },
    {
      key: 'arch',
      name: '迎宾拱门',
      zone: '入口区',
      icon: 'arch',
      sku: 'M-ARCH-01',
      w: 4,
      d: 0.4,
      h: 2.6,
      x: 9,
      y: 9.6,
      qty: 1,
    },
    {
      key: 'sign',
      name: '指引立牌',
      zone: '动线指引区',
      icon: 'sign',
      sku: 'M-SIGN-01',
      w: 0.6,
      d: 0.35,
      h: 1.8,
      x: 14.8,
      y: 9.4,
      qty: 1,
    },
    {
      key: 'corner',
      name: '端景造型',
      zone: '合影区',
      icon: 'backdrop',
      sku: 'M-SIGN-03',
      w: 2.4,
      d: 0.4,
      h: 2.2,
      x: 15.2,
      y: 3.2,
      qty: 1,
    },
    {
      key: 'chairL',
      name: '贵宾椅（左区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 5.8,
      y: 6.9,
      qty: 24,
    },
    {
      key: 'chairR',
      name: '贵宾椅（右区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 12.2,
      y: 6.9,
      qty: 24,
    },
  ],
  walls: [
    { x: 0.3, y: 6.0, w: 0.5, d: 0.5 },
    { x: 17.2, y: 6.0, w: 0.5, d: 0.5 },
  ],
  doors: [
    { x: 9, y: 12, w: 2.4, angleDeg: 0 },
    { x: 0, y: 10.5, w: 1.2, angleDeg: 90 },
  ],
  aisles: [{ x1: 9, y1: 5.0, x2: 9, y2: 8.4, widthM: 1.6 }],
};

const TPL_OPENING_OUTDOOR: LayoutTemplate = {
  key: 'opening_outdoor',
  label: '开幕式/开业 · 户外广场',
  desc: '主舞台与签到区分置两翼，中央主通道 2.0m，预留门洞缓冲与市集摊位区',
  eventHint: '开业 / 户外开幕式 / 市集（户外）',
  venueType: 'outdoor',
  refW: 24,
  refH: 16,
  points: [
    {
      key: 'stage',
      name: '主舞台',
      zone: '主舞台区',
      icon: 'stage',
      sku: 'M-STAGE-02',
      w: 10,
      d: 4,
      h: 0.6,
      x: 12,
      y: 3.0,
      qty: 1,
    },
    {
      key: 'backdrop',
      name: '户外主背景板',
      zone: '主舞台区',
      icon: 'backdrop',
      sku: 'M-BACK-02',
      w: 10,
      d: 0.3,
      h: 5,
      x: 12,
      y: 0.8,
      qty: 1,
    },
    {
      key: 'flowerL',
      name: '舞台花艺台（左）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 5.8,
      y: 5.0,
      qty: 1,
    },
    {
      key: 'flowerR',
      name: '舞台花艺台（右）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 18.2,
      y: 5.0,
      qty: 1,
    },
    {
      key: 'truss',
      name: '灯光桁架',
      zone: '主舞台区',
      icon: 'other',
      sku: 'M-TRUSS-01',
      w: 11,
      d: 0.3,
      h: 0.5,
      x: 12,
      y: 5.4,
      qty: 1,
    },
    {
      key: 'desk',
      name: '签到台',
      zone: '签到区',
      icon: 'desk',
      sku: 'M-DESK-01',
      w: 1.8,
      d: 0.6,
      h: 0.75,
      x: 4.0,
      y: 11.8,
      qty: 1,
    },
    {
      key: 'deskFlower',
      name: '签到花艺',
      zone: '签到区',
      icon: 'flower',
      sku: 'M-FLOWER-02',
      w: 0.8,
      d: 0.5,
      h: 1.1,
      x: 5.45,
      y: 11.8,
      qty: 1,
    },
    {
      key: 'tent',
      name: '签到遮阳篷',
      zone: '签到区',
      icon: 'booth',
      sku: 'M-TENT-01',
      w: 3,
      d: 3,
      h: 2.6,
      x: 4.0,
      y: 14.2,
      qty: 1,
    },
    {
      key: 'arch',
      name: '迎宾拱门',
      zone: '入口区',
      icon: 'arch',
      sku: 'M-ARCH-01',
      w: 4,
      d: 0.4,
      h: 2.6,
      x: 8.2,
      y: 14.2,
      qty: 1,
    },
    {
      key: 'sign',
      name: '指引立牌',
      zone: '动线指引区',
      icon: 'sign',
      sku: 'M-SIGN-01',
      w: 0.6,
      d: 0.35,
      h: 1.8,
      x: 15.8,
      y: 14.2,
      qty: 1,
    },
    {
      key: 'pillarL',
      name: '气球花柱（左）',
      zone: '动线指引区',
      icon: 'flower',
      sku: 'M-FLOWER-03',
      w: 0.5,
      d: 0.5,
      h: 2.4,
      x: 5.85,
      y: 6.4,
      qty: 1,
    },
    {
      key: 'pillarR',
      name: '气球花柱（右）',
      zone: '动线指引区',
      icon: 'flower',
      sku: 'M-FLOWER-03',
      w: 0.5,
      d: 0.5,
      h: 2.4,
      x: 18.15,
      y: 6.4,
      qty: 1,
    },
    {
      key: 'corner',
      name: '端景造型',
      zone: '合影区',
      icon: 'backdrop',
      sku: 'M-SIGN-03',
      w: 2.4,
      d: 0.4,
      h: 2.2,
      x: 20.6,
      y: 3.0,
      qty: 1,
    },
    {
      key: 'chairL',
      name: '贵宾椅（左区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 7.2,
      y: 8.4,
      qty: 8,
    },
    {
      key: 'chairR',
      name: '贵宾椅（右区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 16.8,
      y: 8.4,
      qty: 8,
    },
    {
      key: 'boothL',
      name: '市集摊位帐篷（左）',
      zone: '市集摊位区',
      icon: 'booth',
      sku: 'M-BOOTH-01',
      w: 3,
      d: 3,
      h: 2.6,
      x: 3.0,
      y: 8.5,
      qty: 1,
    },
    {
      key: 'boothR',
      name: '市集摊位帐篷（右）',
      zone: '市集摊位区',
      icon: 'booth',
      sku: 'M-BOOTH-01',
      w: 3,
      d: 3,
      h: 2.6,
      x: 20.8,
      y: 12.5,
      qty: 1,
    },
  ],
  walls: [{ x: 0, y: 0, w: 0.8, d: 0.8 }],
  doors: [{ x: 12, y: 16, w: 3, angleDeg: 0 }],
  aisles: [{ x1: 12, y1: 13.2, x2: 12, y2: 5.9, widthM: 2.0 }],
};

const TPL_ANNUAL_INDOOR: LayoutTemplate = {
  key: 'annual_indoor',
  label: '年会/答谢会 · 室内宴会厅',
  desc: '主舞台 + 中央通道 + 双翼嘉宾席，入口设迎宾拱门与签到台，适合 150–300 人',
  eventHint: '年会 / 周年庆 / 答谢会（室内）',
  venueType: 'indoor',
  refW: 20,
  refH: 14,
  points: [
    {
      key: 'stage',
      name: '主舞台',
      zone: '主舞台区',
      icon: 'stage',
      sku: 'M-STAGE-01',
      w: 9,
      d: 3,
      h: 0.4,
      x: 10,
      y: 2.4,
      qty: 1,
    },
    {
      key: 'backdrop',
      name: '主背景板',
      zone: '主舞台区',
      icon: 'backdrop',
      sku: 'M-BACK-01',
      w: 9,
      d: 0.3,
      h: 4.5,
      x: 10,
      y: 0.75,
      qty: 1,
    },
    {
      key: 'step',
      name: '舞台台阶',
      zone: '主舞台区',
      icon: 'other',
      sku: 'M-STAGE-03',
      w: 1,
      d: 0.4,
      h: 0.4,
      x: 10,
      y: 4.1,
      qty: 1,
    },
    {
      key: 'truss',
      name: '灯光桁架',
      zone: '主舞台区',
      icon: 'other',
      sku: 'M-TRUSS-01',
      w: 10,
      d: 0.3,
      h: 0.5,
      x: 10,
      y: 4.5,
      qty: 1,
    },
    {
      key: 'flowerL',
      name: '舞台花艺台（左）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 4.2,
      y: 4.3,
      qty: 1,
    },
    {
      key: 'flowerR',
      name: '舞台花艺台（右）',
      zone: '主舞台区',
      icon: 'flower',
      sku: 'M-FLOWER-01',
      w: 1.5,
      d: 0.6,
      h: 1,
      x: 15.8,
      y: 4.3,
      qty: 1,
    },
    {
      key: 'desk',
      name: '签到台',
      zone: '签到区',
      icon: 'desk',
      sku: 'M-DESK-01',
      w: 1.8,
      d: 0.6,
      h: 0.75,
      x: 3.2,
      y: 8.4,
      qty: 1,
    },
    {
      key: 'deskFlower',
      name: '签到花艺',
      zone: '签到区',
      icon: 'flower',
      sku: 'M-FLOWER-02',
      w: 0.8,
      d: 0.5,
      h: 1.1,
      x: 4.65,
      y: 8.4,
      qty: 1,
    },
    {
      key: 'arch',
      name: '迎宾拱门',
      zone: '入口区',
      icon: 'arch',
      sku: 'M-ARCH-01',
      w: 4,
      d: 0.4,
      h: 2.6,
      x: 5.0,
      y: 11.4,
      qty: 1,
    },
    {
      key: 'chairL',
      name: '贵宾椅（左区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 6.0,
      y: 8.2,
      qty: 10,
    },
    {
      key: 'chairR',
      name: '贵宾椅（右区）',
      zone: '嘉宾席区',
      icon: 'furniture',
      sku: 'M-CHAIR-01',
      w: 0.5,
      d: 0.5,
      h: 0.8,
      x: 14.0,
      y: 8.2,
      qty: 10,
    },
    {
      key: 'corner',
      name: '端景造型',
      zone: '合影区',
      icon: 'backdrop',
      sku: 'M-SIGN-03',
      w: 2.4,
      d: 0.4,
      h: 2.2,
      x: 17.0,
      y: 3.0,
      qty: 1,
    },
    {
      key: 'sign',
      name: '指引立牌',
      zone: '动线指引区',
      icon: 'sign',
      sku: 'M-SIGN-01',
      w: 0.6,
      d: 0.35,
      h: 1.8,
      x: 16.4,
      y: 11.8,
      qty: 1,
    },
  ],
  walls: [
    { x: 0.3, y: 6.8, w: 0.5, d: 0.5 },
    { x: 19.2, y: 6.8, w: 0.5, d: 0.5 },
  ],
  doors: [{ x: 10, y: 14, w: 2.4, angleDeg: 0 }],
  aisles: [{ x1: 10, y1: 11.6, x2: 10, y2: 6.0, widthM: 1.6 }],
};

const TPL_MARKET: LayoutTemplate = {
  ...TPL_OPENING_OUTDOOR,
  key: 'market_street',
  walls: [],
  label: '街区市集 · 手作体验',
  desc: '沿街双排 6 个摊位，中央留出巡游通道，分设手作体验、问询、合影与小型展演区',
  eventHint: '文创 / 快闪 / 非遗市集 / 亲子工坊',
  points: [
    ...TPL_OPENING_OUTDOOR.points.filter((p) =>
      ['stage', 'backdrop', 'truss', 'flowerL', 'flowerR', 'arch', 'sign', 'corner'].includes(p.key)
    ),
    ...['陶艺', '非遗', '文创', '花植', '茶饮', '伴手礼'].map((name, i) => ({
      key: 'stall' + i,
      name: name + '摊位',
      zone: '市集摊位区',
      icon: 'booth',
      sku: 'M-BOOTH-01',
      w: 3,
      d: 3,
      h: 2.6,
      x: i < 3 ? 2.6 : 21.4,
      y: 7.1 + (i % 3) * 3.45,
      qty: 1,
      rotation: i < 3 ? -90 : 90,
    })),
    ...[7.6, 16.4].flatMap((x, i) => [
      {
        key: 'craft' + i,
        name: ['陶绘体验桌', '非遗体验桌'][i],
        zone: '手作体验区',
        icon: 'furniture',
        sku: 'M-TABLE-01',
        w: 1.8,
        d: 0.6,
        h: 0.75,
        x,
        y: 8.5,
        qty: 1,
      },
      {
        key: 'seat' + i,
        name: '体验座椅 ' + (i + 1),
        zone: '手作体验区',
        icon: 'furniture',
        sku: 'M-CHAIR-01',
        w: 0.5,
        d: 0.5,
        h: 0.8,
        x,
        y: 9.35,
        qty: 3,
      },
    ]),
    {
      key: 'desk',
      name: '问询与集章台',
      zone: '签到区',
      icon: 'desk',
      sku: 'M-DESK-01',
      w: 1.8,
      d: 0.6,
      h: 0.75,
      x: 17.6,
      y: 13.6,
      qty: 1,
    },
  ],
};

const TPL_BRAND: LayoutTemplate = {
  ...TPL_OPENING_INDOOR,
  key: 'brand_show',
  label: '品牌发布 · 主题展陈',
  desc: '主题舞台、双翼展品台和品牌展板，发布区保留 24 个座位，接待区可做洽谈或试用',
  eventHint: '产品发布 / 文旅推介 / 品牌快闪',
  points: [
    ...TPL_OPENING_INDOOR.points
      .filter((p) => p.key !== 'corner')
      .map((p) => (p.key.startsWith('chair') ? { ...p, qty: 12, x: p.key === 'chairL' ? 6.25 : 11.75 } : p)),
    ...[2.25, 15.75].flatMap((x, i) => [
      {
        key: 'panel' + i,
        name: ['品牌故事展板', '产品展示背板'][i],
        zone: '主题展陈区',
        icon: 'backdrop',
        sku: 'M-SIGN-03',
        w: 2.4,
        d: 0.4,
        h: 2.2,
        x,
        y: 1.95,
        qty: 1,
      },
      {
        key: 'table' + i,
        name: ['样品陈列台', '互动试用台'][i],
        zone: '主题展陈区',
        icon: 'furniture',
        sku: 'M-TABLE-01',
        w: 1.8,
        d: 0.6,
        h: 0.75,
        x,
        y: 6.65,
        qty: 1,
      },
    ]),
  ],
};

export const LAYOUT_TEMPLATES: LayoutTemplate[] = [
  TPL_OPENING_INDOOR,
  TPL_OPENING_OUTDOOR,
  TPL_ANNUAL_INDOOR,
  TPL_MARKET,
  TPL_BRAND,
];

export function getTemplate(key: string): LayoutTemplate {
  return LAYOUT_TEMPLATES.find((t) => t.key === key) ?? TPL_OPENING_INDOOR;
}

export function recommendTemplate(eventType: string, venueType: string): string {
  if (eventType === 'market') return 'market_street';
  if (eventType === 'launch') return 'brand_show';
  if (venueType === 'outdoor') return 'opening_outdoor';
  if (eventType === 'annual' || eventType === 'anniversary' || eventType === 'store_opening') return 'annual_indoor';
  return 'opening_indoor';
}

export function buildVenueFromTemplate(
  template: LayoutTemplate,
  boundary: Array<[number, number]>,
  planAssetId: string,
  imageWidthPx: number,
  imageHeightPx: number
): Venue {
  const b = polygonBounds(boundary);
  const bw = Math.max(0.01, b.maxX - b.minX);
  const bh = Math.max(0.01, b.maxY - b.minY);
  const k = Math.min(bw / template.refW, bh / template.refH);
  const ox = b.minX + (bw - template.refW * k) / 2;
  const oy = b.minY + (bh - template.refH * k) / 2;
  const mk = (px: number, py: number): [number, number] => [roundTo(ox + px * k, 3), roundTo(oy + py * k, 3)];
  const walls: WallRect[] = template.walls.map((w, i) => ({
    id: `wall_${i + 1}`,
    ...(() => {
      const [x, y] = mk(w.x, w.y);
      return { x, y, w: roundTo(w.w * k, 2), d: roundTo(w.d * k, 2) };
    })(),
  }));
  const doors: DoorSeg[] = template.doors.map((d, i) => {
    const [x, y] = mk(d.x, d.y);
    return { id: `door_${i + 1}`, x, y, w: roundTo(Math.max(0.8, d.w * k), 2), angleDeg: d.angleDeg };
  });
  const aisles: AisleSeg[] = template.aisles.map((a, i) => {
    const [x1, y1] = mk(a.x1, a.y1);
    const [x2, y2] = mk(a.x2, a.y2);
    return { id: `aisle_${i + 1}`, x1, y1, x2, y2, widthM: roundTo(Math.max(0.8, a.widthM * k), 2) };
  });
  return {
    planAssetId,
    imageWidthPx,
    imageHeightPx,
    calibration: null,
    boundary,
    walls,
    doors,
    aisles,
  };
}

export function onStage(stage: PointItem, p: PointItem): PointItem {
  const angle = (stage.rotation * Math.PI) / 180;
  const dx = stage.spec.w * 0.31,
    dy = stage.spec.d * 0.13;
  return {
    ...p,
    rigId: stage.id,
    rotation: stage.rotation,
    x: roundTo(stage.x + dx * Math.cos(angle) - dy * Math.sin(angle), 3),
    y: roundTo(stage.y + dx * Math.sin(angle) + dy * Math.cos(angle), 3),
    elevation: roundTo((stage.elevation ?? 0) + stage.spec.h, 3),
  };
}

export function generatePointsFromTemplate(
  templateKey: string,
  boundary: Array<[number, number]>,
  brief?: Pick<Project['brief'], 'special' | 'rawText'>
): PointItem[] {
  const template = getTemplate(templateKey);
  const b = polygonBounds(boundary);
  const bw = Math.max(0.01, b.maxX - b.minX);
  const bh = Math.max(0.01, b.maxY - b.minY);
  const k = Math.min(bw / template.refW, bh / template.refH);
  const ox = b.minX + (bw - template.refW * k) / 2;
  const oy = b.minY + (bh - template.refH * k) / 2;
  const points: PointItem[] = template.points.map((p, idx) => ({
    id: uid('pt'),
    name: p.name,
    zone: p.zone,
    icon: p.icon,
    sku: p.sku,
    spec: {
      w: roundTo(Math.max(0.1, p.w * k), 2),
      d: roundTo(Math.max(0.1, p.d * k), 2),
      h: roundTo(Math.max(0.1, p.h * k), 2),
    },
    materialSku: p.sku,
    x: roundTo(ox + p.x * k, 3),
    y: roundTo(oy + p.y * k, 3),
    rotation: p.rotation ?? 0,
    qty: p.qty,
    zOrder: idx,
    source: `模板：${template.label}`,
  }));
  const rig = points.find((p) => p.materialSku === 'M-TRUSS-01');
  if (rig) {
    rig.elevation = roundTo((template.venueType === 'outdoor' ? 6.45 : 5.65) * k, 2);
    for (const side of [-1, 1]) {
      points.push({
        id: uid('pt'),
        rigId: rig.id,
        name: '桁架立柱（' + (side < 0 ? '左' : '右') + '）',
        zone: rig.zone,
        icon: 'upright',
        materialSku: rig.materialSku,
        x: roundTo(rig.x + (side * (rig.spec.w - rig.spec.d)) / 2, 3),
        y: rig.y,
        spec: { w: rig.spec.d, d: rig.spec.d, h: rig.elevation },
        qty: 1,
        zOrder: points.length,
        rotation: 0,
        source: rig.source,
      });
    }
    const h = roundTo(Math.max(0.1, 0.45 * k), 2);
    for (const [i, offset] of [-0.39, -0.16, 0.16, 0.39].entries()) {
      points.push({
        id: uid('pt'),
        rigId: rig.id,
        name: '光束灯 ' + (i + 1),
        zone: rig.zone,
        icon: 'light',
        materialSku: 'M-LIGHT-02',
        x: roundTo(rig.x + offset * rig.spec.w, 3),
        y: rig.y,
        elevation: Math.max(0, roundTo(rig.elevation - h, 2)),
        spec: { w: roundTo(Math.max(0.1, 0.4 * k), 2), d: rig.spec.d, h },
        qty: 1,
        zOrder: points.length,
        rotation: 0,
        source: rig.source,
      });
    }
  }
  const stage = points.find((p) => p.icon === 'stage');
  const text = brief?.special?.trim() || brief?.rawText || '';
  const request = /致辞台|演讲台|发言台|讲台|[四4]\s*个?\s*话筒位/.test(text);
  const exclude =
    /(?:不要|无需|不用|不设|取消|去掉|不需要)(?:设置|安排|预留)?\s*(?:领导)?(?:致辞台|演讲台|发言台|讲台)/.test(text);
  if (stage && request && !exclude && stage.spec.w >= 3 && stage.spec.d >= 1.4) {
    points.push(
      onStage(stage, {
        id: uid('pt'),
        name: '致辞台',
        zone: stage.zone,
        icon: 'lectern',
        materialSku: 'M-PODIUM-01',
        spec: { w: 0.85, d: 0.55, h: 1.45 },
        x: 0,
        y: 0,
        qty: 1,
        rotation: 0,
        zOrder: points.length,
        source: '活动需求',
      })
    );
  }
  return points;
}

export function newProjectCode(existingCount: number): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `ED-${y}${m}${day}-${String(existingCount + 1).padStart(3, '0')}`;
}

export function paletteOf(style: StyleKey): [string, string, string] {
  const map: Record<StyleKey, [string, string, string]> = {
    grand: ['#7A1F1F', '#C9A227', '#F5EBDC'],
    festive: ['#B3261E', '#E7A33E', '#FFF1D6'],
    tech: ['#123C69', '#2E86C1', '#E8F1F8'],
    fresh: ['#2F6B4F', '#D9A441', '#F4F1E6'],
    minimal: ['#2B2B2B', '#B8B2A6', '#F2F1EE'],
    custom: ['#1F4E8C', '#E0642A', '#F5F7FA'],
  };
  return map[style] ?? map.custom;
}

export function hasTemplate(key: string): boolean {
  return LAYOUT_TEMPLATES.some((t) => t.key === key);
}

export function ensureTemplateKey(key: string): string {
  return hasTemplate(key) ? key : 'opening_indoor';
}

export type ProjectLike = Pick<Project, 'brief' | 'points' | 'venue'>;
