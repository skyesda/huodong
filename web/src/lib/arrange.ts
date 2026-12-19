import type { Project, PriceTable, PointItem } from '../types';
import type { DesignIntent } from './creative';
import { computeQuote, quoteContextFor } from './quote';
import { toCents, centsToStr, formatMoney } from './money';
import { kind, newPoint, followRig, beam } from '../scene/layout';
import { validateLayout, polygonBounds } from './geometry';
import { footprint, elevation } from './footprint';
import { composePlan } from './planDoc';
import { uid, MAX_POINTS } from './constants';
import { getTemplate } from './layoutTemplates';

const isSeat = (p: PointItem) => kind(p) === 'chair' && p.zone === '嘉宾席区';
export const seatCount = (p: Project) => p.points.filter(isSeat).reduce((n, x) => n + x.qty, 0);
export function reviewProject(p: Project, pt: PriceTable) {
  const quote = computeQuote(p, pt);
  const notes: string[] = [];
  const stalls = p.brief.creative?.stallCount;
  const count = p.points.filter((x) => x.materialSku === 'M-BOOTH-01').reduce((n, x) => n + x.qty, 0);
  if (stalls && count !== stalls) notes.push('需求 ' + stalls + ' 个摊位，当前 ' + count + ' 个，请复核空间。');
  const target = p.brief.creative?.seats;
  if (target && target !== seatCount(p))
    notes.push('需求 ' + target + ' 个嘉宾席，当前 ' + seatCount(p) + ' 个，请核对座位和通道。');
  if (p.brief.budget && toCents(quote.summary.total) > toCents(p.brief.budget))
    notes.push(
      '超出预算 ' +
        formatMoney(centsToStr(toCents(quote.summary.total) - toCents(p.brief.budget))) +
        '，请确认费用或精简布置。'
    );
  if (quote.reconcile.status !== 'PASS') notes.push('物料与报价尚未对齐。');
  const room = p.venue.room;
  if (room?.shell && p.points.some((x) => elevation(x) + x.spec.h > room.height + 0.01))
    notes.push('部分设备高于场地净高，请调整吊装高度。');
  const stage = p.points.find((x) => kind(x) === 'stage');
  if (
    stage &&
    p.points.some((x) => kind(x) === 'balloon' && x.y > stage.y && Math.abs(stage.x - x.x) < stage.spec.w * 0.42)
  )
    notes.push('气球柱在舞台正前方，可能遮挡主屏。');
  for (const warning of validateLayout(p.points, p.venue))
    if (warning.code !== 'NEAR_BOUNDARY') notes.push(warning.message);
  return [...new Set(notes)];
}
const available = (pts: PointItem[], p: Project, ids: string[]) =>
  !validateLayout(pts, p.venue).some(
    (v) => v.code !== 'NEAR_BOUNDARY' && (ids.includes(v.pointId) || ids.includes(v.otherPointId || ''))
  );
const m = (n: number) => Math.round(n * 100) / 100;
function resizeSeating(p: Project, target: number) {
  const seats = p.points.filter(isSeat);
  if (seats.length !== 2 || target < 2 || target > 400 || p.points.length > 100) return false;
  const b = polygonBounds(p.venue.boundary),
    center = (b.minX + b.maxX) / 2;
  const old = seats.map((s) => ({ ...s }));
  const qty = [Math.ceil(target / 2), Math.floor(target / 2)];
  seats.forEach((s, i) => (s.qty = qty[i]));
  const ids = seats.map((s) => s.id);
  if (available(p.points, p, ids)) return true;
  const clear = Math.max(1.6, ...p.venue.aisles.map((a) => a.widthM)) / 2;
  for (const y of [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1])
    for (const gap of [0.25, 0.65, 1.15, 0.05]) {
      seats.forEach((s, i) => {
        s.x = m(center + Math.sign(old[i].x - center) * (clear + gap + footprint(s).w / 2));
        s.y = m(old[i].y + y);
      });
      if (available(p.points, p, ids)) return true;
    }
  seats.forEach((s, i) => Object.assign(s, old[i]));
  return false;
}

// Keep the centre clear and both rows facing the aisle. Reject the whole change on a conflict.
function fitStalls(p: Project, target: number) {
  const booths = p.points.filter((q) => q.materialSku === 'M-BOOTH-01');
  if (
    !booths.length ||
    p.templateKey !== 'market_street' ||
    target > 12 ||
    p.points.length - booths.length + target > MAX_POINTS ||
    booths.some((q) => q.qty !== 1 || Math.abs(q.rotation) % 180 !== 90)
  )
    return false;
  const box = polygonBounds(p.venue.boundary),
    mid = (box.minX + box.maxX) / 2;
  const rest = p.points.filter((q) => !booths.includes(q));
  const rows = [booths.filter((q) => q.x < mid), booths.filter((q) => q.x >= mid)];
  const arranged: PointItem[] = [];
  const anchor = booths[0];
  for (const side of [0, 1]) {
    const n = side ? Math.floor(target / 2) : Math.ceil(target / 2);
    if (!n) continue;
    const row = rows[side],
      src = row[0] || anchor;
    const width = Math.max(...row.map((q) => q.spec.w), src.spec.w);
    const x = row[0]?.x ?? 2 * mid - anchor.x;
    let found = false;
    for (const gap of [0.45, 0.24, 0.1]) {
      for (const margin of [0.5, 0.22, 0.09]) {
        const candidates = Array.from({ length: n }, (_, i) => {
          const q = row[i] ?? {
            ...structuredClone(src),
            id: uid('pt'),
            rotation: side ? 90 : -90,
            name: '主题摊位 ' + (arranged.length + i + 1),
            zOrder: p.points.length + i + arranged.length,
          };
          return { ...q, x, y: m(box.maxY - margin - width / 2 - (n - 1 - i) * (width + gap)) };
        });
        if (
          !available(
            [...rest, ...arranged, ...candidates],
            p,
            candidates.map((q) => q.id)
          )
        )
          continue;
        arranged.push(...candidates);
        found = true;
        break;
      }
      if (found) break;
    }
    if (!found) return false;
  }
  p.points = [...rest, ...arranged];
  return true;
}

// The model proposes actions. The room geometry and versioned price table decide what can be applied.
export function arrange(
  original: Project,
  table: PriceTable,
  intent: DesignIntent,
  revision = false,
  saveCost = false
) {
  const p: Project = {
    ...original,
    brief: structuredClone(original.brief),
    points: structuredClone(original.points),
    plan: structuredClone(original.plan),
  };
  const actions: string[] = [],
    skipped: string[] = [];
  const items = quoteContextFor(p, table).version.items.filter((i) => i.enabled && i.category === 'material');
  const { moves, extras, ...profile } = intent;
  const creative = { ...p.brief.creative, ...profile };
  if (revision && (intent.color || intent.lightColor || intent.style)) {
    // An earlier colour description must not survive a new visual identity.
    creative.concept =
      intent.concept ||
      (creative.stations?.length
        ? '从迎宾拱门到摊位招牌统一主视觉，以独立的体验桌承接亲子手作。展演区位于街区尽端，主通道保持开敞。'
        : '入口、签到与主舞台沿用同一套视觉语言，主屏以清晰的活动名称为画面中心。');
    creative.execution = intent.execution;
    if (!intent.route && creative.route && /青|蓝|绿|红|橙|紫|粉|金|色/.test(creative.route)) delete creative.route;
  }
  if (revision && intent.style) p.brief.style = intent.style;
  if (typeof intent.night === 'boolean') p.night = intent.night;
  p.brief.creative = creative;
  if (intent.title) actions.push('主视觉「' + intent.title + '」');
  const stage = p.points.find((q) => kind(q) === 'stage');
  if (stage && intent.width && intent.width !== stage.spec.w) {
    const prev = structuredClone(p.points);
    stage.spec.w = m(intent.width);
    followRig(prev, p.points);
    if (!available(p.points, p, [stage.id, ...p.points.filter((q) => q.rigId === stage.id).map((q) => q.id)])) {
      p.points = prev;
      skipped.push('舞台宽 ' + intent.width + ' 米会引起空间冲突，保留原尺寸。');
    } else actions.push('舞台调整为 ' + stage.spec.w + ' 米宽');
  }
  const main = p.points.find((q) => kind(q) === 'stage');
  const stallCount = p.points.filter((q) => q.materialSku === 'M-BOOTH-01').reduce((n, q) => n + q.qty, 0);
  if (intent.stallCount && intent.stallCount !== stallCount) {
    if (items.some((i) => i.sku === 'M-BOOTH-01') && fitStalls(p, intent.stallCount))
      actions.push('沿通道调整为 ' + intent.stallCount + ' 个摊位');
    else skipped.push('现有场地或物料条件无法自动排下 ' + intent.stallCount + ' 个摊位，已保留原布局。');
  }
  let booth = 0;
  for (const q of p.points) {
    const k = kind(q);
    if (intent.color && ['backdrop', 'desk', 'arch', 'lectern', 'panel', 'booth', 'stage'].includes(k))
      q.color = intent.color;
    if (k === 'light') {
      if (intent.lightColor) q.color = intent.lightColor;
      if (intent.lightPower) q.light = { ...beam(q), power: intent.lightPower };
    }
    if (q.materialSku === 'M-BOOTH-01' && intent.stations?.[booth]) q.name = intent.stations[booth++];
    if (q.zone === '手作体验区' && k === 'table' && intent.stations?.length) {
      const idx = q.x < (main?.x ?? 0) ? 0 : 1;
      q.name = (intent.stations[idx] || '手作').replace(/体验(桌)?$/, '') + '体验桌';
    }
    if (main && k === 'balloon' && Math.abs(q.x - main.x) < main.spec.w * 0.42) {
      const old = q.x;
      q.x = m(main.x + Math.sign(q.x - main.x || 1) * main.spec.w * 0.61);
      if (!available(p.points, p, [q.id])) q.x = old;
      else actions.push(q.name + '移至舞台侧翼');
    }
  }
  if (intent.color || intent.lightColor || intent.lightPower) actions.push('统一舞台、迎宾和灯光配色');
  if (booth) actions.push('更新 ' + booth + ' 个摊位招牌');
  for (const move of moves || []) {
    const q = p.points.find((x) => x.id === original.points[move.index - 1]?.id);
    if (!q || q.rigId || !['balloon', 'flower', 'sign', 'desk', 'panel', 'table', 'booth', 'rail'].includes(kind(q)))
      continue;
    const orig = { ...q };
    q.x = m(move.x);
    q.y = m(move.y);
    if (
      !available(p.points, p, [q.id]) ||
      (main && kind(q) === 'balloon' && Math.abs(q.x - main.x) < main.spec.w * 0.42)
    ) {
      Object.assign(q, orig);
      skipped.push(q.name + '建议位置存在遮挡或冲突，保留当前点位。');
    } else if (q.x !== orig.x || q.y !== orig.y) actions.push(q.name + '移至 ' + q.x + ' × ' + q.y + ' 米处');
  }
  if (intent.seats && intent.seats !== seatCount(p)) {
    if (resizeSeating(p, intent.seats)) actions.push('调整到 ' + intent.seats + ' 个嘉宾席');
    else skipped.push('现有座区无法直接容纳 ' + intent.seats + ' 席，未挤占通道。');
  }
  for (const item of extras ?? []) {
    const it = items.find((i) => i.sku === item.sku);
    if (
      !it ||
      ![
        'M-LIGHT-01',
        'M-TABLE-01',
        'M-FLOWER-02',
        'M-SIGN-01',
        'M-PODIUM-01',
        'M-FENCE-01',
        'M-SOFA-01',
        'M-PRINT-01',
      ].includes(it.sku)
    ) {
      skipped.push('未自动添加 ' + item.sku + '，请在组件库确认。');
      continue;
    }
    const qty =
      item.qty - (revision ? 0 : p.points.filter((q) => q.materialSku === item.sku).reduce((n, q) => n + q.qty, 0));
    if (qty <= 0) continue;
    try {
      if (main && item.sku === 'M-LIGHT-01' && qty === 2) {
        const left = newPoint(it, p),
          right = newPoint(it, { ...p, points: [...p.points, left] });
        left.name = '左翼补光灯';
        right.name = '右翼补光灯';
        left.rotation = 43;
        right.rotation = 317;
        for (const lamp of [left, right]) {
          lamp.color = creative.lightColor;
          lamp.light = { ...beam(lamp), power: creative.lightPower ?? beam(lamp).power };
        }
        let placed = false;
        for (const offset of [0.5, 1.2, 1.9, 2.6])
          for (const gap of [0.45, 1.12, 1.8]) {
            if (placed) break;
            left.x = m(main.x - main.spec.w / 2 - offset);
            right.x = m(main.x + main.spec.w / 2 + offset);
            left.y = right.y = m(main.y + main.spec.d / 2 + gap);
            if (available([...p.points, left, right], p, [left.id, right.id])) placed = true;
          }
        if (!placed) throw Error();
        p.points.push(left, right);
        actions.push('舞台两翼各增加 1 台帕灯');
        continue;
      }
      const q = newPoint(it, p, qty);
      if (kind(q) === 'light') {
        q.color = creative.lightColor;
        q.light = { ...beam(q), power: creative.lightPower ?? beam(q).power };
      }
      if (!available([...p.points, q], p, [q.id])) throw Error();
      p.points.push(q);
      actions.push(q.name + '增加 ' + qty + ' 件');
    } catch {
      skipped.push(it.name + '没有合适的空位，未添加。');
    }
  }
  if (saveCost) {
    const total = () => toCents(computeQuote(p, table).summary.total);
    const budget = p.brief.budget ? toCents(p.brief.budget) : 0n;
    for (const [sku, replacement] of [
      ['M-STAGE-02', 'M-STAGE-01'],
      ['M-DESK-02', 'M-DESK-01'],
      ['M-BACK-03', 'M-BACK-02'],
    ]) {
      if (budget && total() <= budget) break;
      if (p.brief.venueType === 'outdoor' && sku === 'M-STAGE-02') continue;
      const cheaper = items.find((i) => i.sku === replacement);
      const current = items.find((i) => i.sku === sku);
      if (!cheaper || !current || toCents(cheaper.unitPriceExclTax) >= toCents(current.unitPriceExclTax)) continue;
      for (const q of p.points.filter((x) => x.materialSku === sku)) {
        q.materialSku = replacement;
        q.name = cheaper.name;
        actions.push(current.name + '改用' + cheaper.name);
      }
    }
    for (const kindToDrop of ['balloon', 'flower']) {
      if (budget && total() <= budget) break;
      const drop = p.points.filter((q) => kind(q) === kindToDrop && q.zone !== '主舞台区');
      if (!drop.length) continue;
      p.points = p.points.filter((q) => !drop.includes(q));
      actions.push('精简' + drop.map((q) => q.name).join('、'));
      if (!budget || total() <= budget) break;
    }
  }
  const create = (v: Project) => composePlan(v.brief, v.points, getTemplate(v.templateKey).label);
  const fresh = create(p);
  if (!p.plan) p.plan = fresh;
  else {
    const prev = create(original);
    for (const k of ['understanding', 'theme', 'zones', 'craft', 'points'] as const) {
      if (p.plan.sections[k] === prev.sections[k] || p.plan.sections[k] === fresh.sections[k] || !revision)
        p.plan.sections[k] = fresh.sections[k];
      else if (fresh.sections[k] !== prev.sections[k]) skipped.push('已保留手动编辑的方案段落，请复核文字与场景。');
    }
    if (intent.title || p.plan.themeTitle === prev.themeTitle) p.plan.themeTitle = fresh.themeTitle;
    p.plan.updatedAt = fresh.updatedAt;
  }
  p.designNotes = [...new Set(skipped)];
  return { p, actions, skipped: p.designNotes };
}
