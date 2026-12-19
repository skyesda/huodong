import type { PointItem, ValidationItem, Venue } from '../types';
import { roundTo } from './money';
import { elevation, footprint } from './footprint';

export interface OBB {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  angleDeg: number;
}

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const EPS = 1e-6;

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

export function obbCorners(o: OBB): Array<[number, number]> {
  const r = degToRad(o.angleDeg);
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = [o.hw, -o.hw, -o.hw, o.hw];
  const dy = [o.hh, o.hh, -o.hh, -o.hh];
  return dx.map((x, i) => [o.cx + x * cos - dy[i] * sin, o.cy + x * sin + dy[i] * cos]);
}

export function obbToAABB(o: OBB): AABB {
  const pts = obbCorners(o);
  return {
    minX: Math.min(...pts.map((p) => p[0])),
    maxX: Math.max(...pts.map((p) => p[0])),
    minY: Math.min(...pts.map((p) => p[1])),
    maxY: Math.max(...pts.map((p) => p[1])),
  };
}

export function pointToOBB(p: PointItem, shrink = 0): OBB {
  const size = footprint(p);
  return {
    cx: p.x,
    cy: p.y,
    hw: Math.max(0.001, size.w / 2 - shrink),
    hh: Math.max(0.001, size.d / 2 - shrink),
    angleDeg: p.rotation,
  };
}

export function aabbOfPoint(p: PointItem): AABB {
  return obbToAABB(pointToOBB(p));
}

export function aabbOverlapArea(a: AABB, b: AABB): number {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (ox <= 0 || oy <= 0) return 0;
  return ox * oy;
}

/** 分离轴定理：两个 OBB 是否重叠（带容差 shrink 应用于第一个矩形） */
export function obbOverlap(a: OBB, b: OBB, shrinkA = 0): boolean {
  const va = obbCorners(a);
  const vb = obbCorners(b);
  const ra = degToRad(a.angleDeg);
  const rb = degToRad(b.angleDeg);
  const axes: Array<[number, number]> = [
    [Math.cos(ra), Math.sin(ra)],
    [-Math.sin(ra), Math.cos(ra)],
    [Math.cos(rb), Math.sin(rb)],
    [-Math.sin(rb), Math.cos(rb)],
  ];
  const shrinkX = shrinkA;
  const shrinkY = shrinkA;
  // 将 a 的四角向其中心收缩，等效缩小 a
  const ca = Math.cos(ra);
  const sa = Math.sin(ra);
  const vashrunk = va.map(([x, y]) => {
    const dx = x - a.cx;
    const dy = y - a.cy;
    const lx = (dx * ca + dy * sa) * (shrinkA > 0 ? Math.max(0, (a.hw - shrinkX) / a.hw) : 1);
    const ly = (-dx * sa + dy * ca) * (shrinkA > 0 ? Math.max(0, (a.hh - shrinkY) / a.hh) : 1);
    return [a.cx + lx * ca - ly * sa, a.cy + lx * sa + ly * ca];
  });
  for (const [ax, ay] of axes) {
    const proj = (pts: number[][]) => {
      let min = Infinity;
      let max = -Infinity;
      for (const [x, y] of pts) {
        const v = x * ax + y * ay;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      return [min, max] as [number, number];
    };
    const [amin, amax] = proj(vashrunk);
    const [bmin, bmax] = proj(vb);
    if (amax <= bmin + EPS || bmax <= amin + EPS) return false;
  }
  return true;
}

export function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  if (poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonBounds(poly: Array<[number, number]>): AABB {
  if (!poly.length) return { minX: 0, minY: 0, maxX: 10, maxY: 8 };
  return {
    minX: Math.min(...poly.map((p) => p[0])),
    maxX: Math.max(...poly.map((p) => p[0])),
    minY: Math.min(...poly.map((p) => p[1])),
    maxY: Math.max(...poly.map((p) => p[1])),
  };
}

export function polygonArea(poly: Array<[number, number]>): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

function doorToOBB(d: { x: number; y: number; w: number; angleDeg: number }, buffer = 1.2): OBB {
  return { cx: d.x, cy: d.y, hw: Math.max(0.3, d.w / 2), hh: buffer, angleDeg: d.angleDeg };
}

function aisleToOBB(a: { x1: number; y1: number; x2: number; y2: number; widthM: number }): OBB {
  const cx = (a.x1 + a.x2) / 2;
  const cy = (a.y1 + a.y2) / 2;
  const dx = a.x2 - a.x1;
  const dy = a.y2 - a.y1;
  const len = Math.hypot(dx, dy) || 0.01;
  return { cx, cy, hw: len / 2, hh: Math.max(0.3, a.widthM / 2), angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** 单人点位校验：边界 / 承重墙 / 门洞 1.2m 缓冲 / 主通道净宽 / 贴边告警 */
export function validateLayout(points: PointItem[], venue: Venue): ValidationItem[] {
  const out: ValidationItem[] = [];
  const boundary = venue.boundary;
  const bounds = polygonBounds(boundary);
  const hasBoundary = boundary.length >= 3;
  const boxes = points.map((p) => pointToOBB(p));
  const boundsByPoint = boxes.map(obbToAABB);

  // 边界越界（按旋转矩形四个真实角点判定，非仅中心点）
  if (hasBoundary) {
    for (const p of points) {
      const corners = obbCorners(pointToOBB(p));
      const outside = corners.some(([x, y]) => !pointInPolygon(x, y, boundary));
      if (outside) {
        out.push({
          code: 'OUT_OF_BOUNDARY',
          level: 'ERROR',
          pointId: p.id,
          message: `「${p.name}」超出场地边界，请移入场内或缩小尺寸`,
        });
      }
    }
  }

  // 承重墙碰撞（容差 0.05m）
  for (const p of points) {
    const a = aabbOfPoint(p);
    for (const w of venue.walls) {
      const wall: AABB = { minX: w.x, minY: w.y, maxX: w.x + w.w, maxY: w.y + w.d };
      const ox = Math.min(a.maxX, wall.maxX) - Math.max(a.minX, wall.minX);
      const oy = Math.min(a.maxY, wall.maxY) - Math.max(a.minY, wall.minY);
      if (ox > 0.05 && oy > 0.05) {
        out.push({
          code: 'HIT_WALL',
          level: 'ERROR',
          pointId: p.id,
          message: `「${p.name}」与承重墙/柱体碰撞，请保持 0.05m 以上净距`,
          value: roundTo(Math.min(ox, oy), 3),
        });
        break;
      }
    }
  }

  // 门洞 1.2m 缓冲
  for (const p of points) {
    for (const d of venue.doors) {
      if (obbOverlap(pointToOBB(p, 0.02), doorToOBB(d))) {
        out.push({
          code: 'BLOCK_DOOR',
          level: 'ERROR',
          pointId: p.id,
          message: `「${p.name}」占用门洞 1.2m 缓冲带，影响疏散与进出`,
        });
        break;
      }
    }
  }

  // 主通道压占（按通道净宽判定）
  for (const p of points) {
    for (const a of venue.aisles) {
      if (obbOverlap(pointToOBB(p, 0.02), aisleToOBB(a))) {
        out.push({
          code: 'BLOCK_AISLE',
          level: 'ERROR',
          pointId: p.id,
          message: `「${p.name}」压占主通道（净宽 ${a.widthM.toFixed(2)}m），请移至通道外侧`,
        });
        break;
      }
    }
  }

  // 点位重叠 > 0.05㎡ 告警
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (
        elevation(points[i]) + points[i].spec.h <= elevation(points[j]) + EPS ||
        elevation(points[j]) + points[j].spec.h <= elevation(points[i]) + EPS
      )
        continue;
      const a = boundsByPoint[i];
      const b = boundsByPoint[j];
      const area = aabbOverlapArea(a, b);
      if (area > 0.05 && obbOverlap(boxes[i], boxes[j])) {
        out.push({
          code: 'OVERLAP',
          level: 'WARN',
          pointId: points[i].id,
          otherPointId: points[j].id,
          message: `「${points[i].name}」与「${points[j].name}」占地重叠，请确认是否遮挡`,
          value: roundTo(area, 3),
        });
      }
    }
  }

  // 贴边告警（距场地边界 < 0.05m，仅针对矩形边界近似）
  if (hasBoundary) {
    const rectBoundary =
      boundary.length === 4 &&
      Math.abs(polygonArea(boundary) - (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY)) < 0.01;
    if (rectBoundary) {
      for (const p of points) {
        const a = aabbOfPoint(p);
        const inside =
          a.minX >= bounds.minX - EPS &&
          a.maxX <= bounds.maxX + EPS &&
          a.minY >= bounds.minY - EPS &&
          a.maxY <= bounds.maxY + EPS;
        if (!inside) continue;
        const dist = Math.min(a.minX - bounds.minX, bounds.maxX - a.maxX, a.minY - bounds.minY, bounds.maxY - a.maxY);
        if (dist < 0.05) {
          out.push({
            code: 'NEAR_BOUNDARY',
            level: 'WARN',
            pointId: p.id,
            message: `「${p.name}」紧贴场地边界（${Math.max(0, dist).toFixed(2)}m），请确认是否遮挡或需预留通道`,
            value: roundTo(Math.max(0, dist), 3),
          });
        }
      }
    }
  }

  return out;
}

export function countByLevel(v: ValidationItem[]) {
  return {
    errors: v.filter((x) => x.level === 'ERROR').length,
    warns: v.filter((x) => x.level === 'WARN').length,
  };
}

export function snapMeters(v: number, step = 0.5): number {
  return roundTo(Math.round(v / step) * step, 3);
}

export function clampToBounds(x: number, y: number, bounds: AABB): [number, number] {
  return [
    roundTo(Math.min(Math.max(x, bounds.minX), bounds.maxX), 3),
    roundTo(Math.min(Math.max(y, bounds.minY), bounds.maxY), 3),
  ];
}

/** 角点排序为凸包顺序（用于面积/路径展示），输入须为矩形四角 */
export function rectCornerPath(p: PointItem): Array<[number, number]> {
  const c = obbCorners(pointToOBB(p));
  const cx = p.x;
  const cy = p.y;
  return c.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
}
