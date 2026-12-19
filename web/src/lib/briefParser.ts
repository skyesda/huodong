import type { Brief, EventType, StyleKey, VenueType } from '../types';
import { DEFAULT_HEADCOUNT, styleMeta } from './constants';
import { toMoneyStr } from './money';

export interface BriefQuestion {
  field: 'headcount' | 'budget' | 'date' | 'style' | 'venueType';
  label: string;
  question: string;
  chips: Array<{ label: string; value: string }>;
}

export interface BriefParseResult {
  brief: Brief;
  hits: string[]; // 命中的原文片段，便于在界面上向用户解释"AI 读到了什么"
  questions: BriefQuestion[];
}

export function defaultBrief(): Brief {
  return {
    eventType: 'opening',
    headcount: DEFAULT_HEADCOUNT,
    budget: '',
    date: '',
    style: 'grand',
    venueType: 'indoor',
    clientName: '',
    special: '',
    rawText: '',
    projectName: '',
    confirmed: false,
    sourceMap: {},
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 2024 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function detectDate(raw: string): string | null {
  let m = raw.match(/(20\d{2})\s*[-年./]\s*(\d{1,2})\s*[-月./]\s*(\d{1,2})\s*[日号]?/);
  if (m) {
    const r = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (r) return r;
  }
  m = raw.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (m) {
    const r = validDate(new Date().getFullYear(), Number(m[1]), Number(m[2]));
    if (r) return r;
  }
  return null;
}

function detectBudget(raw: string): string | null {
  const m = raw.match(
    /(?:预算|费用|报价|总价|上限|控制在|不超过|以内)\s*[：:约为是]?\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*(万|w|W|元|块)?/
  );
  if (!m) return null;
  let v = Number(m[1]);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') v = v * 10000;
  if (v > 999999999.99) return null;
  try {
    return toMoneyStr(v);
  } catch {
    return null;
  }
}

function detectHeadcount(raw: string): number | null {
  const m = raw.match(/(\d{1,4})\s*(?:人|位嘉宾|位|名嘉宾|名|人左右|人规模|人参会|人出席)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 1 || n > 5000) return null;
  return Math.round(n);
}

function detectEventType(raw: string): EventType | null {
  if (/市集|集市|嘉年华|庙会|手作体验|手作工坊|非遗体验|创意摊位/.test(raw)) return 'market';
  if (/品牌快闪|主题展陈|品牌展|新品发布|文旅推介/.test(raw)) return 'launch';
  if (/开幕|启动仪式|启动会|奠基/.test(raw)) return 'opening';
  if (/年会|答谢会|尾牙|团拜/.test(raw)) return 'annual';
  if (/开业|开街|开园|开市|试营业/.test(raw)) return 'store_opening';
  if (/周年|庆典|庆典活动/.test(raw)) return 'anniversary';
  if (/发布|新品|推介|招商/.test(raw)) return 'launch';
  return null;
}

function detectStyle(raw: string): StyleKey | null {
  if (/红金|喜庆|热闹|热烈|中国红|过大年/.test(raw)) return 'festive';
  if (/庄重|大气|隆重|典仪|仪典|正式|政务|领导/.test(raw)) return 'grand';
  if (/科技|蓝白|未来|数字|极简科技|智感|光束/.test(raw)) return 'tech';
  if (/清新|文艺|自然|森系|花艺|木质|小清新/.test(raw)) return 'fresh';
  if (/简约|现代|极简|黑白|留白|高级灰/.test(raw)) return 'minimal';
  return null;
}

function detectVenue(raw: string): VenueType | null {
  if (/室内|厅内/.test(raw)) return 'indoor';
  if (/户外|室外|广场|露天|外场|操场|草坪|街区|沿街/.test(raw)) return 'outdoor';
  if (/室内|会场|展厅|宴会厅|酒店|厅内|礼堂|会议室|大厅/.test(raw)) return 'indoor';
  return null;
}

function detectClient(raw: string): string | null {
  const intro = raw.match(/^\s*我们是([^，,。；\n]{2,28})[，,。；]/);
  if (intro) return intro[1].trim();
  const m = raw.match(
    /(?:客户|甲方|主办方|主办单位|委托方|公司|单位)[：:为是]?\s*([\u4e00-\u9fa5A-Za-z0-9·（）()]{2,24})/
  );
  if (m) return m[1].replace(/[，。,；;].*$/, '');
  return null;
}

function detectSpecial(raw: string): string {
  const parts = raw
    .split(/[。；;\n]/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 0 &&
        /(注意|特殊|要求|必须|不得|预留|需要|需|避免|考虑|不能|一定要|要体现|重点|致辞台|讲台|发言台|话筒位)/.test(s)
    );
  if (!parts.length) return '';
  return parts.slice(0, 4).join('；').slice(0, 300);
}

/** 纯规则解析（无 Key 也能工作）。LLM 仅可在此基础上改写，绝不参与金额与几何计算。 */
export function parseBriefText(raw: string, prev?: Brief): BriefParseResult {
  const base: Brief = prev ? { ...prev, sourceMap: { ...prev.sourceMap } } : defaultBrief();
  const text = raw.trim();
  const hits: string[] = [];
  if (!text) {
    base.rawText = raw;
    base.confirmed = false;
    return { brief: base, hits, questions: questionsFor(base) };
  }

  // 若用户已针对同一段原文人工改过某字段（sourceMap=manual），重新解析时不覆盖
  const prevVals: Partial<Record<keyof Brief, unknown>> = prev ? { ...prev } : {};
  const wasManual = (field: keyof Brief) =>
    prev?.rawText === raw && prev?.sourceMap[field] === 'manual' && prevVals[field] !== undefined;

  base.rawText = raw;
  base.confirmed = false;

  const et = detectEventType(text);
  if (et) {
    if (!wasManual('eventType')) {
      base.eventType = et;
      base.sourceMap.eventType = 'ai';
    }
    hits.push(`活动类型：${eventLabel(et)}`);
  } else if (!wasManual('eventType')) {
    base.sourceMap.eventType =
      prev?.sourceMap.eventType === 'ai' ? 'default' : (prev?.sourceMap.eventType ?? 'default');
  }

  const hc = detectHeadcount(text);
  if (hc) {
    if (!wasManual('headcount')) {
      base.headcount = hc;
      base.sourceMap.headcount = 'ai';
    }
    hits.push(`人数规模：约 ${hc} 人`);
  } else if (!prev || prev.rawText !== raw) {
    if (!wasManual('headcount')) {
      base.headcount = prev?.headcount ?? DEFAULT_HEADCOUNT;
      base.sourceMap.headcount = prev?.sourceMap.headcount === 'manual' ? 'manual' : 'default';
    }
  }

  const bd = detectBudget(text);
  if (bd) {
    if (!wasManual('budget')) {
      base.budget = bd;
      base.sourceMap.budget = 'ai';
    }
    hits.push(`预算：¥${bd}`);
  } else if (!prev || prev.rawText !== raw) {
    if (!wasManual('budget')) {
      base.budget = prev?.budget ?? '';
      base.sourceMap.budget =
        prev?.sourceMap.budget === 'manual'
          ? 'manual'
          : prev?.budget
            ? (prev?.sourceMap.budget ?? 'default')
            : 'default';
    }
  }

  const dt = detectDate(text);
  if (dt) {
    if (!wasManual('date')) {
      base.date = dt;
      base.sourceMap.date = 'ai';
    }
    hits.push(`活动日期：${dt}`);
  } else if (!wasManual('date')) {
    base.date = prev?.rawText === raw ? prev.date : '';
    base.sourceMap.date =
      prev?.rawText === raw && prev.date && prev.sourceMap.date === 'manual'
        ? 'manual'
        : prev?.rawText === raw && prev.date
          ? (prev.sourceMap.date ?? 'default')
          : 'default';
  }

  const st = detectStyle(text);
  if (st) {
    if (!wasManual('style')) {
      base.style = st;
      base.sourceMap.style = 'ai';
    }
    hits.push(`风格倾向：${styleMeta(st).label}`);
  } else if (!wasManual('style')) {
    base.style = prev?.sourceMap.style === 'ai' ? 'grand' : (prev?.style ?? 'grand');
    base.sourceMap.style =
      prev?.rawText === raw && prev?.style && prev?.sourceMap.style === 'manual'
        ? 'manual'
        : prev?.rawText === raw && prev?.style && prev?.sourceMap.style === 'ai'
          ? 'ai'
          : 'default';
  }

  const vt = detectVenue(text);
  if (vt) {
    if (!wasManual('venueType')) {
      base.venueType = vt;
      base.sourceMap.venueType = 'ai';
    }
    hits.push(`场地类型：${vt === 'indoor' ? '室内' : '户外'}`);
  } else if (!wasManual('venueType')) {
    base.venueType = prev?.rawText === raw ? prev.venueType : 'indoor';
    base.sourceMap.venueType =
      prev?.rawText === raw && prev?.sourceMap.venueType === 'manual'
        ? 'manual'
        : prev?.rawText === raw && prev?.sourceMap.venueType === 'ai'
          ? 'ai'
          : 'default';
  }

  const cname = detectClient(text);
  if (cname) {
    if (!wasManual('clientName')) {
      base.clientName = cname;
      base.sourceMap.clientName = 'ai';
    }
    hits.push(`客户/主办方：${cname}`);
  } else if (!wasManual('clientName')) {
    base.clientName = prev?.rawText === raw ? prev.clientName : (prev?.clientName ?? '');
    base.sourceMap.clientName =
      prev?.rawText === raw && prev?.clientName && prev?.sourceMap.clientName === 'manual'
        ? 'manual'
        : prev?.rawText === raw && prev?.clientName
          ? (prev.sourceMap.clientName ?? 'default')
          : 'default';
  }

  const sp = detectSpecial(text);
  if (sp && !wasManual('special')) {
    base.special = sp;
    base.sourceMap.special = 'ai';
    hits.push('特殊要求：已从原文抽取');
  } else if (!wasManual('special')) {
    base.special = prev?.rawText === raw ? prev.special : (prev?.special ?? '');
    base.sourceMap.special = prev?.rawText === raw && prev?.special ? (prev.sourceMap.special ?? 'default') : 'default';
  }

  if (!base.projectName || !wasManual('projectName')) {
    if (prev?.rawText !== raw || !prev?.projectName) {
      const who = base.clientName ? `${base.clientName} · ` : '';
      base.projectName = `${who}${eventLabel(et ?? base.eventType)}布置方案`;
      base.sourceMap.projectName = base.clientName ? 'ai' : 'default';
    }
  }

  // 确保预算格式规范
  if (base.budget) {
    try {
      base.budget = toMoneyStr(base.budget);
    } catch {
      base.budget = '';
    }
  }
  return { brief: base, hits, questions: questionsFor(base) };
}

function eventLabel(t: EventType): string {
  const map: Record<EventType, string> = {
    opening: '开幕式',
    annual: '年会',
    store_opening: '开业',
    anniversary: '周年庆',
    launch: '发布会',
    market: '市集',
    other: '活动',
  };
  return map[t];
}

/** 仅针对"仍为默认值/缺失"的关键字段最多追问 3 条，可一键跳过 */
export function questionsFor(brief: Brief): BriefQuestion[] {
  const qs: BriefQuestion[] = [];
  const src = brief.sourceMap;
  if (!src.headcount || src.headcount === 'default') {
    qs.push({
      field: 'headcount',
      label: '人数规模',
      question: '预计到场人数大约多少？当前暂按 120 人估算。',
      chips: [
        { label: '80 人', value: '80' },
        { label: '120 人', value: '120' },
        { label: '200 人', value: '200' },
        { label: '300 人', value: '300' },
      ],
    });
  }
  if (!brief.budget || !src.budget || src.budget === 'default') {
    qs.push({
      field: 'budget',
      label: '预算上限',
      question: '布置预算上限是多少？（留空将不校验超支，可稍后在报价单中补充）',
      chips: [
        { label: '2 万', value: '20000' },
        { label: '3 万', value: '30000' },
        { label: '5 万', value: '50000' },
        { label: '暂无上限', value: '' },
      ],
    });
  }
  if (!brief.date) {
    qs.push({
      field: 'date',
      label: '活动日期',
      question: '活动在哪一天举办？',
      chips: [{ label: '暂未确定', value: '' }],
    });
  }
  if (qs.length < 3 && (!src.style || src.style === 'default')) {
    qs.push({
      field: 'style',
      label: '风格倾向',
      question: '更倾向哪种视觉风格？当前先按「庄重大气」处理。',
      chips: [
        { label: '庄重大气', value: 'grand' },
        { label: '喜庆红金', value: 'festive' },
        { label: '科技蓝白', value: 'tech' },
        { label: '文艺清新', value: 'fresh' },
        { label: '简约现代', value: 'minimal' },
      ],
    });
  }
  if (qs.length < 3 && (!src.venueType || src.venueType === 'default')) {
    qs.push({
      field: 'venueType',
      label: '场地类型',
      question: '活动场地是室内还是户外？当前先按「室内」处理。',
      chips: [
        { label: '室内', value: 'indoor' },
        { label: '户外', value: 'outdoor' },
      ],
    });
  }
  return qs.slice(0, 3);
}

/** 对 Brief 做落盘前校验，返回错误文案或 null */
export function validateBrief(b: Brief): string | null {
  if (!b.projectName.trim()) return '请填写项目名称';
  if (!Number.isInteger(b.headcount) || b.headcount < 1 || b.headcount > 5000) return '人数需为 1–5000 的整数';
  if (b.budget) {
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(b.budget)) return '预算格式不正确（最多 9 位整数、2 位小数）';
  }
  if (b.date && !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return '日期格式应为 YYYY-MM-DD';
  return null;
}

/** 供演示与测试使用：把任意文本解析为 brief（补齐项目名） */
export function quickBrief(raw: string): Brief {
  const r = parseBriefText(raw);
  const b = r.brief;
  if (!b.projectName) b.projectName = `${b.clientName ? b.clientName + ' · ' : ''}${eventLabel(b.eventType)}布置方案`;
  return b;
}
