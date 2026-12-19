// 点位图光栅化（Canvas）：导出 PNG / 嵌入 PPTX / 打印使用；与工作台 Konva 画布共用同一坐标系（米 → 像素）
import type { Project } from '../../types';
import { polygonBounds } from '../geometry';
import { footprint, unitOffset } from '../footprint';
import { loadImage } from '../watermark';
import { specTextOf } from '../bom';

export const ZONE_COLORS: Record<string, string> = {
  入口区: '#C05621',
  签到区: '#0E7C7B',
  动线指引区: '#4A5568',
  嘉宾席区: '#6B46C1',
  主舞台区: '#1F4E8C',
  合影区: '#B7791F',
  展示区: '#97266D',
  市集摊位区: '#2C7A7B',
  花艺区: '#2F855A',
};

export function zoneColor(zone: string): string {
  return ZONE_COLORS[zone] ?? '#1F4E8C';
}

export interface PointMapOptions {
  width?: number;
  planImage?: HTMLImageElement | null;
  showTitle?: boolean;
  showLegend?: boolean;
  versionLabel?: string;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of text) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

export async function loadPlanImageElement(dataUrl: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!dataUrl) return null;
  try {
    return await loadImage(dataUrl);
  } catch {
    return null;
  }
}

export async function renderPointMapPng(
  project: Project,
  opts: PointMapOptions = {}
): Promise<{ dataUrl: string; width: number; height: number }> {
  const W = Math.round(opts.width ?? 2000);
  const boundary = project.venue?.boundary?.length
    ? project.venue.boundary
    : ([
        [0, 0],
        [18, 0],
        [18, 12],
        [0, 12],
      ] as Array<[number, number]>);
  const b = polygonBounds(boundary);
  const bw = Math.max(0.5, b.maxX - b.minX);
  const bh = Math.max(0.5, b.maxY - b.minY);
  const ppm = W / bw;
  const H = Math.round(bh * ppm);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  const units = W / 2000;
  const zones = new Map<string, number>();
  if (opts.showLegend !== false) {
    for (const p of project.points) zones.set(p.zone, (zones.get(p.zone) ?? 0) + p.qty);
  }
  const header = opts.showTitle ? Math.round(84 * units) : 0;
  const footer = Math.ceil(zones.size / 8) * Math.round(60 * units);
  canvas.height = header + H + footer;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布上下文');

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, canvas.height);
  ctx.save();
  ctx.translate(0, header);
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();

  const tx = (mx: number) => (mx - b.minX) * ppm;
  const ty = (my: number) => (my - b.minY) * ppm;
  const k = Math.min(1.5, Math.max(0.8, ppm / 100)); // 以 100px/m 为基准的视觉缩放因子

  // 背景：底图或纸质网格
  ctx.fillStyle = '#F7F5EF';
  ctx.fillRect(0, 0, W, H);
  if (opts.planImage) {
    try {
      ctx.drawImage(opts.planImage, 0, 0, W, H);
    } catch {
      /* 底图失败则保留网格 */
    }
  } else {
    ctx.strokeStyle = '#E4E0D5';
    ctx.lineWidth = 1;
    for (let x = Math.ceil(b.minX); x < b.maxX; x++) {
      ctx.beginPath();
      ctx.moveTo(tx(x), 0);
      ctx.lineTo(tx(x), H);
      ctx.stroke();
    }
    for (let y = Math.ceil(b.minY); y < b.maxY; y++) {
      ctx.beginPath();
      ctx.moveTo(0, ty(y));
      ctx.lineTo(W, ty(y));
      ctx.stroke();
    }
  }

  // 场地边界
  ctx.beginPath();
  boundary.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(tx(x), ty(y));
    else ctx.lineTo(tx(x), ty(y));
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(31,78,138,0.05)';
  ctx.fill();
  ctx.strokeStyle = '#1F4E8C';
  ctx.lineWidth = Math.max(2, 3 * k);
  ctx.setLineDash([12 * k, 8 * k]);
  ctx.stroke();
  ctx.setLineDash([]);

  const venue = project.venue;
  if (venue) {
    // 通道（净宽带 + 中心虚线）
    for (const a of venue.aisles || []) {
      const x1 = tx(a.x1);
      const y1 = ty(a.y1);
      const x2 = tx(a.x2);
      const y2 = ty(a.y2);
      ctx.strokeStyle = 'rgba(31,78,140,0.10)';
      ctx.lineWidth = a.widthM * ppm;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(31,78,140,0.55)';
      ctx.lineWidth = Math.max(1.5, 2 * k);
      ctx.setLineDash([10 * k, 8 * k]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';
    }
    // 墙/柱
    for (const w of venue.walls || []) {
      ctx.fillStyle = 'rgba(31,43,58,0.78)';
      ctx.fillRect(tx(w.x), ty(w.y), w.w * ppm, w.d * ppm);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = Math.max(1, 1.2 * k);
      ctx.strokeRect(tx(w.x) + 2, ty(w.y) + 2, Math.max(0, w.w * ppm - 4), Math.max(0, w.d * ppm - 4));
    }
    // 门洞（1.2m 缓冲椭圆 + 红色门线）
    for (const d of venue.doors || []) {
      const cx = tx(d.x);
      const cy = ty(d.y);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((d.angleDeg * Math.PI) / 180);
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(d.w * ppm * 0.5, 0.6 * ppm), 0.6 * ppm, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(224,100,42,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(224,100,42,0.65)';
      ctx.lineWidth = Math.max(1.5, 2 * k);
      ctx.setLineDash([8 * k, 6 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-d.w * ppm * 0.5, 0);
      ctx.lineTo(d.w * ppm * 0.5, 0);
      ctx.strokeStyle = '#E0642A';
      ctx.lineWidth = Math.max(4, 6 * k);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 点位
  const points = project.points.slice().sort((a, p) => a.zOrder - p.zOrder);
  for (const p of points) {
    const cx = tx(p.x);
    const cy = ty(p.y);
    const col = p.icon === 'lectern' ? '#A86812' : zoneColor(p.zone);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((p.rotation * Math.PI) / 180);
    const size = footprint(p);
    const wPx = Math.max(2, size.w * ppm);
    const dPx = Math.max(2, size.d * ppm);
    ctx.fillStyle = hexA(col, 0.26);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.5, 2.6 * k);
    roundRectPath(ctx, -wPx / 2, -dPx / 2, wPx, dPx, Math.min(8 * k, wPx / 4, dPx / 4));
    ctx.fill();
    ctx.stroke();
    if (size.n > 1) {
      const w = p.spec.w * ppm,
        d = p.spec.d * ppm;
      ctx.fillStyle = hexA(col, 0.78);
      for (let i = 0; i < size.n; ++i) {
        const { x, z } = unitOffset(size, i);
        roundRectPath(ctx, x * ppm - w / 2, z * ppm - d / 2, w, d, Math.min(4 * k, w / 4, d / 4));
        ctx.fill();
      }
    }
    ctx.restore();

    // 标签（不随矩形旋转，保证可读）
    const nameSize = Math.max(11, Math.min(20, 15 * k));
    const subSize = Math.max(9, Math.min(15, 11.5 * k));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${nameSize}px "Noto Sans SC","Microsoft YaHei",sans-serif`;
    const pw = Math.max(wPx, dPx) - 6;
    const label = p.icon === 'upright' ? p.name.replace('桁架立柱（', '立柱').replace('）', '') : p.name;
    const lines = wrapText(ctx, label + (p.qty > 1 ? ` ×${p.qty}` : ''), Math.max(96, pw));
    const sub = `${p.qty > 1 ? '单件 ' : ''}${p.spec.w}×${p.spec.d}m`;
    const totalH = lines.length * (nameSize + 3) + subSize + 2;
    let ly = cy - totalH / 2 + nameSize / 2;
    ctx.lineJoin = 'round';
    for (const ln of lines) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(2.5, 4 * k);
      ctx.strokeText(ln, cx, ly);
      ctx.fillStyle = '#16202E';
      ctx.fillText(ln, cx, ly);
      ly += nameSize + 3;
    }
    ctx.font = `500 ${subSize}px "Noto Sans SC","Microsoft YaHei",sans-serif`;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(2, 3.5 * k);
    ctx.strokeText(sub, cx, ly + 1);
    ctx.fillStyle = '#3A4A5E';
    ctx.fillText(sub, cx, ly + 1);
  }

  ctx.restore();
  // 图例与项目标题留在独立页边，保持整张底图和场地坐标可见。
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (header) {
    ctx.fillStyle = '#142a45';
    ctx.fillRect(0, 0, W, header);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${28 * units}px "Microsoft YaHei",sans-serif`;
    ctx.fillText(project.name + ' · 点位图', 28 * units, header / 2, W * 0.52);
    ctx.textAlign = 'right';
    ctx.font = `500 ${18 * units}px "Microsoft YaHei",sans-serif`;
    ctx.fillText(
      `${opts.versionLabel ?? 'v' + project.version}   /   ${+bw.toFixed(2)} × ${+bh.toFixed(2)} m   /   ${points.length} 个点位   /   示意，非实测`,
      W - 28 * units,
      header / 2,
      W * 0.42
    );
  }
  ctx.textAlign = 'left';
  ctx.font = `500 ${18 * units}px "Microsoft YaHei",sans-serif`;
  Array.from(zones).forEach(([zone, count], i) => {
    const x = (28 + (i % 8) * 245) * units;
    const y = header + H + (Math.floor(i / 8) + 0.5) * 60 * units;
    ctx.fillStyle = zoneColor(zone);
    roundRectPath(ctx, x, y - 8 * units, 17 * units, 17 * units, 3 * units);
    ctx.fill();
    ctx.fillStyle = '#273d57';
    ctx.fillText(`${zone}  × ${count}`, x + 28 * units, y, 210 * units);
  });
  return { dataUrl: canvas.toDataURL('image/png'), width: W, height: canvas.height };
}

export function hexA(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const v =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(v, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function pointsSummary(project: Project): string {
  return project.points.length ? `${project.points.length} 个点位（${specTextOf(project.points[0])} 等）` : '暂无点位';
}
