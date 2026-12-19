import type { Project, PriceTable } from '../types';
import { computeQuote } from './quote';
import { formatMoney, centsToStr, toCents } from './money';
import { uid, nowISO } from './constants';
import { validateLayout } from './geometry';
import { elevation } from './footprint';
import { buildBom } from './bom';
import { quoteContextFor } from './quote';

export const phases = ['待确认', '待派工', '待搭建', '待验收', '待结清', '已结单', '已取消'] as const;
export const actions = ['登记客户确认', '派发执行单', '登记搭建完成', '验收与撤场', '结单'];
export type Phase = (typeof phases)[number];
export const demoProject = (id: string) => /^proj_demo[12]$/.test(id);
export function basis(p: Project, pt: PriceTable) {
  const q = computeQuote(p, pt);
  return JSON.stringify([
    p.name,
    p.brief,
    p.venue,
    p.points,
    p.bomRemarks,
    p.plan?.themeTitle,
    p.plan?.sections,
    p.night,
    p.feeRows,
    p.discountType,
    p.discountValue,
    p.priceTableId,
    q.priceTableVersion,
    q.lines,
    q.summary,
  ]);
}
interface Entry {
  at: string;
  operator: string;
  name: string;
  detail: string;
  version: number;
}
export interface Revision {
  id: string;
  file: string;
  basis: string;
  total: string;
  points: number;
  priceVersion: number;
  at: string;
  items: ReturnType<typeof buildBom>;
  positions: string[];
  version: number;
}
export interface Order {
  id: string;
  number: string;
  project: string;
  client: string;
  date: string;
  owner: string;
  revision: number;
  status: Phase;
  versions: Revision[];
  history: Entry[];
  paid: string;
}
export type Action = 'advance' | 'cancel' | 'payment' | 'refund' | 'return';
export function validOrder(p: Project, pt: PriceTable) {
  const q = computeQuote(p, pt);
  if (
    !p.plan ||
    !p.points.length ||
    q.reconcile.status !== 'PASS' ||
    toCents(q.summary.total) <= 0n ||
    q.lines.some((l) => toCents(l.unitPrice) <= 0n)
  )
    throw Error('需完成方案并核对全部有效单价与报价。');
  if (validateLayout(p.points, p.venue).some((v) => v.level === 'ERROR')) throw Error('请先处理点位冲突。');
  return q;
}
export function freeze(
  p: Project,
  pt: PriceTable,
  file: string,
  operator: string,
  client: string,
  reason: string,
  previous?: Order
): Order {
  const q = validOrder(p, pt);
  if (!operator.trim() || !client.trim() || !p.brief.date) throw Error('请填写客户、经办人和活动日期。');
  if (previous && (['已结单', '已取消'].includes(previous.status) || !reason.trim() || previous.id !== p.id))
    throw Error('修订需填写变更原因，已结束的订单需另建项目。');
  const at = nowISO(),
    version = (previous?.versions.length || 0) + 1;
  const record: Revision = {
    id: uid('pack'),
    file,
    at,
    version,
    basis: basis(p, pt),
    total: q.summary.total,
    priceVersion: q.priceTableVersion,
    points: p.points.length,
    items: buildBom(p.points, quoteContextFor(p, pt).version, p.bomRemarks),
    positions: p.points.map((m, i) =>
      [
        i + 1,
        m.name,
        m.zone,
        m.materialSku,
        m.qty,
        [m.spec.w, m.spec.d, m.spec.h].join('×') + ' m',
        '中心 ' + m.x + ',' + m.y + ' m',
        '朝向 ' + m.rotation + '°',
        '离地 ' + elevation(m) + ' m',
      ].join(' | ')
    ),
  };
  if (previous && toCents(previous.paid) > toCents(record.total))
    throw Error('请核实退款并登记后重发，累计收款已超出新报价。');
  const entry = {
    at,
    operator: operator.trim(),
    version,
    name: previous ? '修订后待重新确认' : '生成待确认客户包',
    detail: [reason.trim(), formatMoney(record.total)].filter(Boolean).join(' · '),
  };
  return {
    id: p.id,
    number: previous?.number || uid('DD').toUpperCase(),
    project: p.name,
    client: client.trim(),
    date: p.brief.date,
    owner: operator.trim(),
    revision: (previous?.revision || 0) + 1,
    status: '待确认',
    paid: previous?.paid || '0.00',
    versions: [record, ...(previous?.versions || [])],
    history: [entry, ...(previous?.history || [])],
  };
}
export function progress(
  current: Order,
  action: Action,
  operator: string,
  detail: string,
  amount: string,
  changed: boolean
): Order {
  const index = phases.indexOf(current.status);
  const v = current.versions[0];
  if (index < 0 || index > 4) throw Error('订单已结束。');
  if (!operator.trim() || !detail.trim()) throw Error('请登记经办人和凭据或说明。');
  const next = structuredClone(current);
  let name = '',
    memo = detail.trim();
  if (action === 'advance') {
    if (changed) throw Error('方案或价格已变更，请先修订并重新取得客户确认。');
    if (index === 4 && toCents(current.paid) !== toCents(v.total)) throw Error('尚有未结款项。');
    name = actions[index];
    next.status = phases[index + 1];
  } else if (action === 'cancel') {
    if (toCents(current.paid) > 0n) throw Error('仍有收款，请先处理实际退款并登记。');
    name = '取消订单';
    next.status = '已取消';
  } else if (action === 'return') {
    if (index !== 3) throw Error('仅待验收订单可以返工。');
    name = '验收退回';
    next.status = '待搭建';
  } else {
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || toCents(amount) <= 0n)
      throw Error('请输入正金额，保留至多两位小数。');
    if (action === 'payment' && (index === 0 || changed)) throw Error('请先确认当前报价。');
    const paid = toCents(current.paid) + (action === 'refund' ? -1n : 1n) * toCents(amount);
    if (paid < 0n || paid > toCents(v.total)) throw Error('金额超出可收或可退范围。');
    name = action === 'payment' ? '登记收款' : '登记退款';
    next.paid = centsToStr(paid);
    memo = formatMoney(amount) + ' · ' + memo;
  }
  next.history.unshift({ at: nowISO(), version: v.version, operator: operator.trim(), name, detail: memo });
  next.revision++;
  return next;
}
export function workTicket(order: Order) {
  const v = order.versions[0];
  return [
    '现场执行单  ' + order.number + '  /  第 ' + v.version + ' 版',
    order.project,
    order.date,
    '客户  ' + order.client,
    '经办  ' + order.owner,
    ...order.history.filter((e) => e.version === v.version && e.name === '派发执行单').map((e) => '派工  ' + e.detail),
    '',
    '备料清单',
    ...v.items.map(
      (r) =>
        '□ ' + [r.sku, r.name, r.specText, r.material, r.qty + r.unit, r.zone, r.remark].filter(Boolean).join(' | ')
    ),
    '',
    '点位与规格（宽×深×高，平面图左上角为原点）',
    ...v.positions,
    '',
    '□ 进场复尺与现场交底    □ 备料清点    □ 搭建复核    □ 验收    □ 撤场与归还',
    '现场负责人 __________    客户确认 __________',
  ].join('\r\n');
}
