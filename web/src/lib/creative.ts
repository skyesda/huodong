import type { Brief, Creative, StyleKey } from '../types';
import { idbGetAsset } from './assets';
import { eventTypeLabel } from './constants';
import { parseBriefText, questionsFor } from './briefParser';

type RecordValue = Record<string, unknown>;
const object = (x: unknown): x is RecordValue => !!x && typeof x === 'object' && !Array.isArray(x);
// 过滤输入中的控制字符，防止模型输出夹带不可见内容
const text = (x: unknown, limit: number) =>
  typeof x === 'string'
    ? x
        .replace(/[<>\u0000-\u001F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, limit) || undefined
    : undefined;
const copy = (x: unknown, n: number) => {
  const s = text(x, n);
  return s &&
    !/(?:[1-9]\d*(?:\.\d+)?\s*(?:米|人|元|张|把|台|座|个|盏|万|平方|席|组|块|支|套|点位|摊位)|[一二三四五六七八九十两半]+(?:米|平方米|元|人|把|张|座|个摊位)|预算|报价|到场人数|通过验收|保证安全|https?:)/i.test(
      s
    )
    ? s
    : undefined;
};
const number = (x: unknown, low: number, high: number) =>
  typeof x === 'number' && Number.isFinite(x) && x >= low && x <= high ? x : undefined;
const integer = (x: unknown, low: number, high: number) => (Number.isInteger(x) ? number(x, low, high) : undefined);
const hex = (x: unknown) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);
export interface DesignIntent extends Creative {
  moves?: { index: number; x: number; y: number }[];
}
const styles = ['grand', 'festive', 'tech', 'fresh', 'minimal'];
export function normalizedDesign(r: RecordValue): DesignIntent {
  const color = hex(r.color);
  const darkEnough =
    color &&
    parseInt(color.slice(1, 3), 16) * 0.3 + parseInt(color.slice(3, 5), 16) * 0.6 + parseInt(color.slice(5), 16) * 0.1 <
      168;
  const value: DesignIntent = {
    title: text(r.title, 20)?.replace(/[·｜|]/g, ' '),
    subtitle: text(r.subtitle, 26)?.replace(/[·｜|]/g, ' '),
    concept: copy(r.concept, 146),
    route: copy(r.route, 132),
    execution: copy(r.execution, 142),
    review: text(r.review, 164),
    color: darkEnough ? color : undefined,
    lightColor: hex(r.lightColor),
    lightPower: integer(r.lightPower, 20, 95),
    style: typeof r.style === 'string' && styles.includes(r.style) ? (r.style as StyleKey) : undefined,
    night: typeof r.night === 'boolean' ? r.night : undefined,
    seats: integer(r.seats, 1, 5000),
    width: number(r.width, 1, 50),
    stations: Array.isArray(r.stations)
      ? r.stations
          .slice(0, 10)
          .map((s) => text(s, 10))
          .filter((s): s is string => !!s)
      : undefined,
    extras: Array.isArray(r.extras)
      ? r.extras
          .filter(object)
          .slice(0, 5)
          .flatMap((e) =>
            typeof e.sku === 'string' && /^M-[A-Z]+-\d{2}$/.test(e.sku) && integer(e.qty, 1, 12)
              ? [{ sku: e.sku, qty: Number(e.qty) }]
              : []
          )
      : undefined,
    moves: Array.isArray(r.moves)
      ? r.moves
          .filter(object)
          .slice(0, 5)
          .flatMap((e) =>
            integer(e.index, 1, 500) && number(e.x, 0, 500) !== undefined && number(e.y, 0, 500) !== undefined
              ? [{ index: Number(e.index), x: Number(e.x), y: Number(e.y) }]
              : []
          )
      : undefined,
  };
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && (!Array.isArray(v) || v.length))
  );
}
const qtyOf = (value?: string) =>
  value === '两'
    ? 2
    : Number(value) ||
      ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(value || '');
export function limitExtras(intent: DesignIntent, request: string, revision = false) {
  const products: Record<string, RegExp> = {
    'M-LIGHT-01': /帕灯|补光灯|灯架/,
    'M-FLOWER-02': /花艺|鲜花|桌花/,
    'M-TABLE-01': /长桌|条桌|体验桌/,
    'M-SIGN-01': /指引牌|指示牌|导视牌|立牌/,
    'M-FENCE-01': /护栏|铁马/,
    'M-PODIUM-01': /致辞台|演讲台|发言台|讲台/,
    'M-SOFA-01': /沙发/,
    'M-PRINT-01': /导视板|KT板/,
  };
  const result = { ...intent };
  const count = request.match(
    /(\d{1,3}|十二|十一|[一二三四五六七八九十两])\s*(?:个|组|处|家|顶)?\s*(?:特色|手作|创意|文创|非遗|市集|标准|主题|互动|独立){0,2}(?:摊位|市集摊|展摊)/
  );
  if (
    count &&
    qtyOf(count[1]) > 0 &&
    !/(新增|增加|减少|去掉|删除|不设|不要|保留|保持)[^，。；,]{0,9}摊位/.test(request) &&
    (!revision || /调整到|改为|一共|改成|共设|只要|改到|总共|总数/.test(request))
  )
    result.stallCount = qtyOf(count[1]);
  const seen = new Set<string>();
  const extras = [];
  for (const [sku, product] of Object.entries(products)) {
    for (const clause of request.split(/[，。！、；,;\n]/)) {
      if (!product.test(clause) || /不加|不要|不增|无需|取消|保留|移除|去掉|删减|减少|保持|不变/.test(clause)) continue;
      const name = '(?:' + product.source + ')';
      const amount = '(\\d{1,3}|十二|十一|[一二三四五六七八九十两])\\s*[盏台支张套座把个组块盆面只]?';
      const value =
        clause.match(new RegExp(amount + '\\s*' + name))?.[1] || clause.match(new RegExp(name + '\\s*' + amount))?.[1];
      const qty = qtyOf(value);
      if (qty <= 0 || qty > 12 || seen.has(sku)) continue;
      if (
        revision
          ? !/加|增|补|添|增设/.test(clause)
          : !intent.extras?.some((e) => e.sku === sku) && !/加|增|补|添|设|配/.test(clause)
      )
        continue;
      seen.add(sku);
      extras.push({ sku, qty });
    }
  }
  if (extras.length) result.extras = extras;
  else delete result.extras;
  if (
    !/座位|椅子|把椅|座席|席位|嘉宾席|人就座|全[员部]就座|人一座|\d+\s*席/.test(request) ||
    /(保持|保留|不改).{0,5}(座位|座席|嘉宾席)/.test(request)
  )
    delete result.seats;
  if (!/舞台[^。；，,]{0,12}[\d一二三四五六七八九十两].{0,3}(米|m)/i.test(request)) delete result.width;
  if (/(保留|保持|不改|沿用).{0,12}(活动名|主题|标题|名称)/.test(request)) {
    delete result.title;
    delete result.subtitle;
  }
  if (/(保留|保持|不改|沿用).{0,12}摊位/.test(request)) delete result.stations;
  return result;
}

export async function askDesigner(task: 'brief' | 'revision', input: string, images: string[], signal: AbortSignal) {
  const res = await fetch('/api/designer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-EventDraft': 'design' },
    body: JSON.stringify({ task, input, images }),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!data || !res.ok || !object(data.result)) throw Error(data?.error || '请使用本机启动程序连接 DeepSeek');
  if (!Object.keys(normalizedDesign(data.result)).length) throw Error('本次没有生成可用建议，请补充活动要求。');
  return data.result as RecordValue;
}
// Re-encode locally before opt-in submission. Do not include file names or EXIF.
export async function jpeg(src: string, max = 1050) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}
export async function briefDesign(raw: string, prior: Brief, ids: string[], signal: AbortSignal) {
  const images = await Promise.all(
    ids.map(async (id) => {
      const src = await idbGetAsset(id);
      if (!src) throw Error('未找到场地图片，请重新上传或关闭看图选项。');
      return jpeg(src);
    })
  );
  const r = await askDesigner(
    'brief',
    JSON.stringify({
      需求: raw,
      图片: images.length ? '请先判断各图是平面图还是场地照片，不能将透视图作为平面图' : '未提供',
      可增配物料: {
        'M-LIGHT-01': '帕灯',
        'M-TABLE-01': '长桌',
        'M-FLOWER-02': '花艺',
        'M-SIGN-01': '指引立牌',
        'M-PODIUM-01': '致辞台',
      },
    }),
    images,
    signal
  );
  const result = parseBriefText(raw, prior);
  const b = result.brief;
  const set = <K extends keyof Brief>(k: K, v: Brief[K] | undefined) => {
    if (v === undefined || prior.sourceMap[k] === 'manual') return;
    b[k] = v;
    b.sourceMap[k] = 'ai';
  };
  const creative = limitExtras(normalizedDesign(r), raw);
  delete creative.moves;
  if (prior.sourceMap.style === 'manual' && creative.style !== prior.style) {
    delete creative.color;
    delete creative.lightColor;
    delete creative.style;
  }
  b.creative = creative;
  if (['annual', 'anniversary', 'store_opening', 'market', 'launch', 'opening', 'other'].includes(String(r.eventType)))
    set('eventType', r.eventType as Brief['eventType']);
  if (r.venueType === 'outdoor' || r.venueType === 'indoor') set('venueType', r.venueType);
  if (creative.style) set('style', creative.style);
  if (!b.budget && integer(r.budget, 1, 999999999)) set('budget', Number(r.budget).toFixed(2));
  if (b.sourceMap.headcount !== 'ai') set('headcount', integer(r.headcount, 1, 5000));
  if (
    !b.date &&
    typeof r.date === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(r.date) &&
    Number.isFinite(Date.parse(r.date)) &&
    new Date(r.date).toISOString().startsWith(r.date)
  )
    set('date', r.date);
  const client = text(r.clientName, 38);
  if (client && raw.includes(client)) set('clientName', client);
  if (!b.special) set('special', text(r.special, 220));
  set(
    'projectName',
    creative.title
      ? creative.title + ' · ' + eventTypeLabel(b.eventType) + '布置方案'
      : (b.clientName || '') + eventTypeLabel(b.eventType) + '布置方案'
  );
  b.confirmed = false;
  result.questions = questionsFor(b);
  result.hits = [
    eventTypeLabel(b.eventType),
    b.venueType === 'outdoor' ? '户外' : '室内',
    b.headcount + ' 人',
    ...(b.budget ? ['预算 ¥' + b.budget] : []),
  ];
  return result;
}
