import type { PointItem, QuoteLine, QuoteSummary } from '../types';
import { centsToStr, formatMoney, toCents } from './money';
import { elevation } from './footprint';

// Read the same immutable snapshot as the order guard, including older local revisions.
function decode(basis: string) {
  const values = JSON.parse(basis);
  if (
    !Array.isArray(values) ||
    values.length !== 15 ||
    !Array.isArray(values[3]) ||
    !Array.isArray(values[13]) ||
    !values[14]?.total
  )
    throw Error('未知的订单版本');
  return {
    points: values[3] as PointItem[],
    lines: values[13] as QuoteLine[],
    summary: values[14] as QuoteSummary,
    values,
  };
}
function signed(n: bigint) {
  return (n > 0n ? '+' : '') + formatMoney(centsToStr(n));
}
function position(p: PointItem) {
  return [p.zone, '中心 ' + p.x + ',' + p.y + ' m', '离地 ' + elevation(p) + ' m', p.rotation + '°'].join(' · ');
}
function size(p: PointItem) {
  return [p.spec.w, p.spec.d, p.spec.h].join('×') + ' m';
}
function describe(p: PointItem) {
  return [p.name, p.qty + ' 件', size(p), position(p)].join(' · ');
}
function appearance(p: PointItem) {
  const l = p.light;
  return [p.finish, p.color, l && '灯光 ' + [l.power, l.tilt, l.spread].join('/')].filter(Boolean).join(' ') || '默认';
}
function quoteRows(lines: QuoteLine[]) {
  const index = new Map<string, QuoteLine>();
  const occurrences = new Map<string, number>();
  for (const row of lines) {
    const key = JSON.stringify([row.sku, row.pointIds.length ? [...row.pointIds].sort() : row.name]);
    const count = occurrences.get(key) || 0;
    index.set(key + '#' + count, row);
    occurrences.set(key, count + 1);
  }
  return index;
}
function price(row: QuoteLine | undefined) {
  return row ? row.qty + row.unit + ' × ' + formatMoney(row.unitPrice) : '无';
}

export function orderChanges(before: string, after: string) {
  try {
    const a = decode(before),
      b = decode(after);
    const delta = toCents(b.summary.total) - toCents(a.summary.total);
    const rows: string[] = [],
      locations: string[] = [];
    const old = quoteRows(a.lines),
      next = quoteRows(b.lines);
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      const x = old.get(id),
        y = next.get(id);
      const diff = toCents(y?.subtotal || '0') - toCents(x?.subtotal || '0');
      if (diff !== 0n || price(x) !== price(y))
        rows.push((y || x)!.name + '（未税）  ' + price(x) + ' → ' + price(y) + '    ' + signed(diff));
    }
    const discount = toCents(a.summary.discountAmt) - toCents(b.summary.discountAmt);
    const tax = toCents(b.summary.taxAmt) - toCents(a.summary.taxAmt);
    if (discount) rows.push('折扣对总价的影响  ' + signed(discount));
    if (tax || a.summary.taxRatePct !== b.summary.taxRatePct)
      rows.push('税额变化  ' + signed(tax) + '  ·  新税率 ' + b.summary.taxRatePct);
    const previous = new Map(a.points.map((p) => [p.id, p]));
    for (const p of b.points) {
      const q = previous.get(p.id);
      if (!q) {
        locations.push('新增  ' + describe(p));
        continue;
      }
      previous.delete(p.id);
      const notes: string[] = [];
      for (const [key, from, to] of [
        ['名称', q.name, p.name],
        ['物料', q.materialSku, p.materialSku],
        ['件数', q.qty, p.qty],
        ['规格', size(q), size(p)],
        ['位置', position(q), position(p)],
        ['外观', appearance(q), appearance(p)],
      ])
        if (from !== to) notes.push(key + ' ' + from + ' → ' + to);
      if (q.modelId !== p.modelId) notes.push('更换模型');
      if (notes.length) locations.push(p.name + '  ' + notes.join('，'));
    }
    for (const p of previous.values()) locations.push('移除  ' + describe(p));
    const labels = [
      '项目名称',
      '需求与客户信息',
      '场地',
      '',
      '物料备注',
      '主题',
      '方案文案',
      '昼夜设置',
      '附加费',
      '折扣方式',
      '折扣值',
      '价目表',
      '价格版本',
    ];
    const other = labels.filter((label, i) => label && JSON.stringify(a.values[i]) !== JSON.stringify(b.values[i]));
    if (other.length) locations.push('另请复核  ' + other.join('、'));
    if (!locations.length && !rows.length) locations.push('请对照两版原件核对细节。');
    return {
      amount: delta === 0n ? '含税总价不变' : '含税差额 ' + signed(delta),
      totals: formatMoney(a.summary.total) + ' → ' + formatMoney(b.summary.total),
      rows,
      locations,
    };
  } catch {
    return null;
  }
}
