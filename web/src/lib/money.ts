import { MONEY_MAX_UPPER_CENTS } from './constants';

// 所有金额使用 BigInt「分」参与计算，ROUND_HALF_UP 到分；禁止二进制浮点累加。

export function roundHalfUpDiv(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new Error('除数为零');
  const neg = a < 0n !== b < 0n;
  const aa = a < 0n ? -a : a;
  const bb = b < 0n ? -b : b;
  const q = aa / bb;
  const r = aa % bb;
  const out = r * 2n >= bb ? q + 1n : q;
  return neg ? -out : out;
}

/** 将十进制字符串（元）解析为分（BigInt），超过 2 位小数部分按 ROUND_HALF_UP 处理 */
export function toCents(v: string | number | null | undefined): bigint {
  if (v === null || v === undefined) return 0n;
  let s = typeof v === 'number' ? v.toFixed(4) : String(v).trim();
  if (s === '' || s === '-' || s === '.') return 0n;
  if (/e/i.test(s)) throw new Error('金额不支持科学计数法');
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (!/^\d*(\.\d*)?$/.test(s)) throw new Error(`非法金额：${v}`);
  const [intPartRaw, fracRaw = ''] = s.split('.');
  const intPart = intPartRaw || '0';
  const frac = (fracRaw + '0000').slice(0, 4); // 4 位：前 2 位为分，后 2 位用于舍入
  const yuan = BigInt(intPart);
  const centsPart = BigInt(frac.slice(0, 2));
  const rest = BigInt(frac.slice(2, 4));
  let cents = yuan * 100n + centsPart + (rest >= 50n ? 1n : 0n);
  if (neg) cents = -cents;
  return cents;
}

export function centsToStr(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const yuan = abs / 100n;
  const fen = abs % 100n;
  const f = fen.toString().padStart(2, '0');
  return `${neg ? '-' : ''}${yuan.toString()}.${f}`;
}

export function toMoneyStr(v: string | number | null | undefined): string {
  return centsToStr(toCents(v));
}

export function formatMoney(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '¥0.00';
  let cents: bigint;
  try {
    cents = typeof v === 'string' && /^-?[\d,]+(\.\d+)?$/.test(v) ? toCents(v.replace(/,/g, '')) : toCents(v);
  } catch {
    return '¥—';
  }
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const yuan = (abs / 100n).toString();
  const fen = (abs % 100n).toString().padStart(2, '0');
  const withComma = yuan.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}¥${withComma}.${fen}`;
}

export function formatMoneyPlain(v: string | number | null | undefined): string {
  try {
    const s = centsToStr(toCents(v ?? 0));
    const neg = s.startsWith('-');
    const body = neg ? s.slice(1) : s;
    const [i, f] = body.split('.');
    return `${neg ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${f}`;
  } catch {
    return '—';
  }
}

/** 数量（字符串，最多 2 位小数）× 未税单价（元）→ 行小计（分） */
export function mulQtyPrice(qty: string, unitPrice: string): bigint {
  const q = toCents(qty); // 以 0.01 为最小单位
  const p = toCents(unitPrice); // 分
  return roundHalfUpDiv(q * p, 100n);
}

/** 比例折扣（百分比，最多 2 位小数）→ 折扣金额（分） */
export function calcPercentDiscount(baseCents: bigint, pct: string): bigint {
  const p = toCents(pct);
  if (p <= 0n) return 0n;
  if (p > 10000n) return baseCents;
  return roundHalfUpDiv(baseCents * p, 10000n);
}

/** 税率以小数 4 位表示（"0.0600"），计算税额（分） */
export function calcTax(netCents: bigint, taxRate: string): bigint {
  const scaled = toRateScaled(taxRate); // 10000 = 100%
  return roundHalfUpDiv(netCents * scaled, 10000n);
}

/** "0.0600" → 600n（万分之一为单位的比率）；"6" 之类非法值抛错 */
export function toRateScaled(rate: string): bigint {
  const s = rate.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`非法税率：${rate}`);
  const [i, f = ''] = s.split('.');
  const frac = (f + '0000').slice(0, 4);
  return BigInt(i) * 10000n + BigInt(frac);
}

/** 税率小数 → 百分比展示字符串（"0.0600" → "6.00%"） */
export function taxRatePercent(rate: string): string {
  try {
    // toRateScaled 的结果恰好等于「百分比 × 100」，即百分比两位小数的数值
    return `${centsToStr(toRateScaled(rate))}%`;
  } catch {
    return '—';
  }
}

/** 百分比字符串（"6.00"）→ 税率小数（"0.0600"） */
export function pctToRate(pct: string): string {
  const c = toCents(pct); // 6.00% → 600n
  const int = c / 10000n;
  const frac = (c % 10000n).toString().padStart(4, '0');
  return `${int}.${frac}`;
}

/** 税率小数（"0.0600"）→ 可编辑百分比（"6.00"） */
export function rateToPct(rate: string): string {
  return centsToStr(toRateScaled(rate));
}

const DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
const UNITS = ['', '拾', '佰', '仟'];

function sectionToChinese(section: number): string {
  let s = '';
  let zero = false;
  let unitPos = 0;
  let n = section;
  while (n > 0) {
    const d = n % 10;
    if (d === 0) {
      if (s !== '' && !zero) {
        zero = true;
        s = DIGITS[0] + s;
      }
    } else {
      zero = false;
      s = DIGITS[d] + UNITS[unitPos] + s;
    }
    n = Math.floor(n / 10);
    unitPos++;
  }
  return s;
}

function intToChinese(num: number): string {
  if (num === 0) return '零';
  const groups: number[] = [];
  let n = num;
  while (n > 0) {
    groups.push(n % 10000);
    n = Math.floor(n / 10000);
  }
  const bigUnits = ['', '万', '亿', '万亿'];
  let res = '';
  let needZero = false;
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) {
      if (res !== '') needZero = true;
      continue;
    }
    let part = sectionToChinese(g);
    if (res !== '' && (needZero || g < 1000)) part = '零' + part;
    res += part + bigUnits[i];
    needZero = false;
  }
  return res;
}

/** 人民币大写：0→零元整；0.05→伍分；1.10→壹元壹角；1001.00→壹仟零壹元整 */
export function rmbUpper(input: string | bigint): string {
  const cents = typeof input === 'bigint' ? input : toCents(input);
  if (cents < 0n) throw new Error('大写金额不支持负数');
  if (cents > MONEY_MAX_UPPER_CENTS) throw new Error('金额超过大写支持上限 999,999,999.99');
  const abs = cents;
  const yuan = Number(abs / 100n);
  const jiao = Number((abs / 10n) % 10n);
  const fen = Number(abs % 10n);
  if (yuan === 0 && jiao === 0 && fen === 0) return '零元整';
  let out = '';
  if (yuan > 0) out += intToChinese(yuan) + '元';
  if (jiao > 0) {
    out += DIGITS[jiao] + '角';
  } else if (yuan > 0 && fen > 0) {
    out += '零';
  }
  if (fen > 0) {
    out += DIGITS[fen] + '分';
  } else if (yuan > 0 && jiao === 0) {
    out += '整';
  }
  return out;
}

/** 大写反向解析器：校验汇总大写与小写互逆一致；非法返回 null */
export function parseRmbUpper(upper: string): bigint | null {
  const s = upper.trim().replace(/^人民币/, '');
  if (!s) return null;
  let total = 0;
  let section = 0;
  let number = 0;
  let yuan = -1;
  let jiao = -1;
  let fen = -1;
  let seenAny = false;
  const digitMap: Record<string, number> = {};
  DIGITS.forEach((d, i) => (digitMap[d] = i));
  for (const ch of s) {
    if (digitMap[ch] !== undefined) {
      const prev = digitMap[ch];
      if (prev === 0) {
        // 零作为占位符；若连续数字（非法）仍按前值处理
        if (number === 0) number = 0;
        continue;
      }
      number = prev;
      seenAny = true;
    } else if (ch === '拾') {
      section += (number || 1) * 10;
      number = 0;
      seenAny = true;
    } else if (ch === '佰') {
      section += (number || 1) * 100;
      number = 0;
      seenAny = true;
    } else if (ch === '仟') {
      section += (number || 1) * 1000;
      number = 0;
      seenAny = true;
    } else if (ch === '万') {
      section = (section + number) * 10000;
      total += section;
      section = 0;
      number = 0;
      seenAny = true;
    } else if (ch === '亿') {
      total = (total + section + number) * 100000000;
      section = 0;
      number = 0;
      seenAny = true;
    } else if (ch === '元') {
      yuan = total + section + number;
      total = 0;
      section = 0;
      number = 0;
      seenAny = true;
    } else if (ch === '角') {
      jiao = number;
      number = 0;
      seenAny = true;
    } else if (ch === '分') {
      fen = number;
      number = 0;
      seenAny = true;
    } else if (ch === '整' || ch === '正') {
      continue;
    } else {
      return null;
    }
  }
  if (!seenAny) return null;
  if (number !== 0 || total !== 0 || section !== 0) return null;
  const y = yuan > 0 ? yuan : 0;
  const j = jiao > 0 ? jiao : 0;
  const f = fen > 0 ? fen : 0;
  return BigInt(y) * 100n + BigInt(j) * 10n + BigInt(f);
}

export function validateMoneyInput(raw: string): string | null {
  const s = raw.trim();
  if (s === '') return '不能为空';
  if (/e/i.test(s)) return '不支持科学计数法';
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return '请输入非负金额，最多 2 位小数';
  return null;
}

export function clampNum(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function roundTo(n: number, digits: number): number {
  const p = Math.pow(10, digits);
  return Math.round((n + Number.EPSILON) * p) / p;
}
