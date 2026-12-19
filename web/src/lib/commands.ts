// 对话改稿：把自然语言编辑指令解析为确定性"补丁"，先预览、再应用（可撤销）
import type { DiscountType, PointItem, PriceTableVersion, Project } from '../types';
import { toCents } from './money';
import { MONEY_MAX_UPPER_CENTS } from './constants';
import { refreshUnderstanding } from './planDoc';
import { validateBrief } from './briefParser';
import { beam, finishes, kind, labelOf, newPoint } from '../scene/layout';
import type { StyleKey } from '../types';
import { generatePointsFromTemplate } from './layoutTemplates';

export type CommandAction =
  | { type: 'scene'; style?: StyleKey; night?: boolean; edits: string[] }
  | { type: 'add'; sku: string; qty: number }
  | { type: 'appearance'; targetId: string; patch: Partial<PointItem> }
  | { type: 'resize_point'; targetId: string; dim: 'w' | 'd' | 'h'; value: number }
  | { type: 'qty_point'; targetId: string; qty: number }
  | { type: 'rotate_point'; targetId: string; deg: number }
  | { type: 'move_point'; targetId: string; dx: number; dy: number }
  | { type: 'swap_material'; targetId: string; sku: string }
  | { type: 'remove_point'; targetId: string }
  | { type: 'discount'; discountType: DiscountType; discountValue: string }
  | { type: 'budget'; value: string }
  | { type: 'rename_theme'; themeTitle: string };

export interface ParsedCommand {
  ok: boolean;
  action?: CommandAction;
  summary: string; // 解析说明（展示给用户）
  error?: string;
  hints: string[];
}

export interface AppliedCommand {
  project: Project;
  changes: string[];
}

export const HINTS = [
  '生成 3D 布置方案',
  '生成蓝白科技风 3D 方案',
  '生成 3D 方案，主舞台宽 9 米，添加 2 台帕灯',
  '添加 6 把贵宾椅',
  '添加 2 台帕灯',
  '光束灯 1 亮度调到 90%',
  '主舞台换成木纹',
  '主背景板改成蓝色',
  '主舞台加宽到 8 米',
  '主背景板加高到 3.5 米',
  '签到台数量改为 2 个',
  '主舞台旋转 0 度',
  '花艺台向右移动 0.5 米',
  '主背景板换成 M-BACK-02',
  '打九折',
  '立减 500 元',
  '取消折扣',
  '预算改为 3 万',
  '主题改为「鎏金启幕 · 新章」',
];

const CN: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

export function cnToNumber(input: string): number | null {
  const s = input.trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (CN[s] !== undefined) return CN[s];
  if (s === '十') return 10;
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) {
    const tens = m[1] ? CN[m[1]] : 1;
    const ones = m[2] ? CN[m[2]] : 0;
    return tens * 10 + ones;
  }
  return null;
}

const NUM_RE = '(-?\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十]+)';

function parseNum(s: string | undefined): number | null {
  if (s === undefined || s === null) return null;
  return cnToNumber(s);
}

export function findPoint(text: string, points: PointItem[]): PointItem | null {
  if (!points.length) return null;
  const candidates = points
    .slice()
    .map((p) => {
      let score = 0;
      if (text.replace(/\s/g, '').includes(p.name.replace(/\s/g, ''))) score = p.name.length * 10;
      else {
        // 名称片段匹配（至少 2 字连续）
        for (let len = Math.min(4, p.name.length); len >= 2; len--) {
          for (let i = 0; i + len <= p.name.length; i++) {
            const frag = p.name.slice(i, i + len);
            if (text.includes(frag)) {
              score = Math.max(score, len * 5);
            }
          }
        }
        if (score === 0) {
          const alias = p.name.replace(/^(主|小|大|长|圆)/, '');
          if (alias.length >= 2 && text.includes(alias)) score = alias.length * 3;
        }
      }
      return { p, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.length - b.p.name.length);
  return candidates.length ? candidates[0].p : null;
}

function fail(error: string, hints = HINTS): ParsedCommand {
  return { ok: false, summary: '', error, hints };
}

/** 把一句话解析为可执行补丁（不修改任何数据） */
export function parseCommand(raw: string, project: Project, version: PriceTableVersion): ParsedCommand {
  const text = raw.trim();
  if (!text) return fail('请先输入改稿指令，例如"主舞台加宽到 8 米"。');
  const points = project.points;
  const styles: Array<[RegExp, StyleKey]> = [
    [/科技|蓝白/, 'tech'],
    [/清新|自然/, 'fresh'],
    [/喜庆/, 'festive'],
    [/简约/, 'minimal'],
    [/庄重|红金/, 'grand'],
  ];
  const style = styles.find(([r]) => r.test(text))?.[1];
  const night = /夜景|夜间/.test(text) ? true : /日景|白天/.test(text) ? false : undefined;
  if (
    (/(?:生成|打开|查看|进入|切换|预览)/.test(text) && /3\s*d|三维/i.test(text)) ||
    (/^(?:换成|切换到|切换为)(?:.+风格?|夜景|日景)$/.test(text) && (style || night !== undefined))
  ) {
    const edits = text
      .split(/[，,；;。\n]+/)
      .map((s) => s.trim())
      .filter((s) => s && !/3\s*d|三维/i.test(s));
    if (edits.length > 12) return fail('一次最多执行 12 项布置调整。');
    return {
      ok: true,
      action: { type: 'scene', style, night, edits: edits.filter((s) => s !== text) },
      summary: '按场地与当前点位生成 3D 布置示意',
      hints: HINTS,
    };
  }
  const add = text.match(
    new RegExp(
      `^(?:请|帮我|请帮我)?(?:添加|增加(?!到)|新增|摆放|加上)\\s*(?:${NUM_RE}\\s*(?:个|套|台|把|张|组|盏|座|块)?)?\\s*(.+)$`
    )
  );
  if (add) {
    const qty = add[1] ? parseNum(add[1]) : 1;
    if (!qty || !Number.isInteger(qty) || qty < 1 || qty > 200) return fail('新增数量需为 1–200 的整数。');
    const q = add[2].trim().replace(/[。！]$/, '');
    const items = version.items.filter((i) => i.enabled && i.category === 'material');
    const item =
      items.find((i) => i.sku === q || labelOf(i) === q) ??
      items.find((i) => q.length >= 2 && (labelOf(i).includes(q) || i.name.includes(q))) ??
      items.find(
        (i) =>
          i.sku ===
          (
            {
              演讲台: 'M-PODIUM-01',
              发言台: 'M-PODIUM-01',
              讲台: 'M-PODIUM-01',
              椅子: 'M-CHAIR-01',
              桌子: 'M-TABLE-01',
              灯光: 'M-LIGHT-01',
              灯具: 'M-LIGHT-01',
            } as Record<string, string>
          )[q]
      );
    if (!item) return fail('未找到可用物料，请使用组件库名称或 SKU。');
    return {
      ok: true,
      action: { type: 'add', sku: item.sku, qty },
      summary: `新增 ${labelOf(item)} × ${qty}`,
      hints: HINTS,
    };
  }

  // 1) 折扣
  if (/取消折扣|不打折|去掉折扣|恢复原价/.test(text)) {
    return {
      ok: true,
      action: { type: 'discount', discountType: 'none', discountValue: '' },
      summary: '取消折扣：恢复原价',
      hints: HINTS,
    };
  }
  const zhe = text.match(/打?\s*([0-9.]+|[一二三四五六七八九两])\s*折/);
  if (zhe) {
    const n = parseNum(zhe[1]);
    if (n === null || n <= 0 || n >= 10) return fail('折扣需在 0–10 折之间（如"九折"表示 9 折）。');
    const offPct = Math.round((100 - n * 10) * 100) / 100;
    return {
      ok: true,
      action: { type: 'discount', discountType: 'percent', discountValue: String(offPct) },
      summary: `按比例折扣：${n} 折（减免 ${offPct}%）`,
      hints: HINTS,
    };
  }
  const fixed = text.match(
    /(?:立减|直减|减免|减掉|减去|优惠|折扣额?)\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*(万|w|W|元|块)?/
  );
  if (fixed && /立减|直减|减免|减掉|减去|优惠/.test(text)) {
    let v = Number(fixed[1]);
    if (fixed[2] === '万' || fixed[2] === 'w' || fixed[2] === 'W') v = v * 10000;
    if (!Number.isFinite(v) || v <= 0) return fail('请填写正确的立减金额。');
    if (toCents(v.toFixed(2)) > MONEY_MAX_UPPER_CENTS) return fail('立减金额超出允许范围。');
    return {
      ok: true,
      action: { type: 'discount', discountType: 'fixed', discountValue: v.toFixed(2) },
      summary: `固定立减：¥${v.toFixed(2)}`,
      hints: HINTS,
    };
  }

  // 2) 预算
  const bd = text.match(
    /预算\s*(?:改为|改成|调整为|设为|设为|为|是|：|:)?\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*(万|w|W|元|块)?/
  );
  if (bd) {
    let v = Number(bd[1]);
    if (bd[2] === '万' || bd[2] === 'w' || bd[2] === 'W') v = v * 10000;
    if (!Number.isFinite(v) || v < 0) return fail('请填写正确的预算金额。');
    const val = v.toFixed(2);
    const err = validateBrief({ ...project.brief, budget: val });
    if (err) return fail(err);
    return { ok: true, action: { type: 'budget', value: val }, summary: `预算上限调整为 ¥${val}`, hints: HINTS };
  }
  if (/取消预算|清空预算|不设预算/.test(text)) {
    return { ok: true, action: { type: 'budget', value: '' }, summary: '清除预算上限', hints: HINTS };
  }

  // 3) 主题名
  const rn = text.match(
    /(?:主题|标题|方案名|主题名)\s*(?:改为|改成|换成|设为|更新为)\s*[「“"']?([^」”"']{2,40})[」”"']?/
  );
  if (rn) {
    const val = rn[1].trim();
    return {
      ok: true,
      action: { type: 'rename_theme', themeTitle: val },
      summary: `方案主题改为「${val}」`,
      hints: HINTS,
    };
  }

  // 4) 针对点位的操作
  const target = findPoint(text, points);
  const needTarget = (): ParsedCommand =>
    fail(
      points.length
        ? `没有在指令中找到要修改的点位名称。可以这样写："主舞台加宽到 8 米"、"签到台数量改为 2 个"。`
        : '当前项目还没有点位，请先在点位图中添加。'
    );

  // 4.1 删除
  if (/删除|移除|去掉|删掉/.test(text)) {
    if (!target) return needTarget();
    return {
      ok: true,
      action: { type: 'remove_point', targetId: target.id },
      summary: `删除点位「${target.name}」`,
      hints: HINTS,
    };
  }

  // 4.2 更换物料
  if (target) {
    const colors: Record<string, string> = {
      蓝色: '#285bbe',
      金色: '#d4a544',
      红色: '#b52631',
      白色: '#ffffff',
      绿色: '#31865c',
      黑色: '#212633',
      紫色: '#8854bf',
      暖白: '#ffdc9c',
    };
    const patch: Partial<PointItem> = {};
    const name = Object.keys(colors).find((c) => text.includes(c));
    const color = text.match(/#[0-9a-f]{6}\b/i)?.[0] ?? (name && colors[name]);
    if (color) patch.color = color;
    const finish = finishes.find((f) => text.includes(f));
    if (finish) patch.finish = finish;
    const lum = text.match(/亮度(?:调到|改为|设为|调整为)?\s*(\d+(?:\.\d+)?)\s*%?/);
    if (lum) {
      if (kind(target) !== 'light' || Number(lum[1]) > 100) return fail('请指定灯具名称及 0–100% 的亮度。');
      patch.light = { ...beam(target), power: Number(lum[1]) };
    }
    const lift = text.match(/离地(?:高度)?(?:调到|改为|设为|调整为)?\s*(\d+(?:\.\d+)?)\s*(?:米|m)/);
    if (lift) {
      if (Number(lift[1]) > 60) return fail('离地高度需在 0–60 米之间。');
      patch.elevation = Number(lift[1]);
    }
    if (Object.keys(patch).length)
      return {
        ok: true,
        action: { type: 'appearance', targetId: target.id, patch },
        summary: `已调整「${target.name}」的 3D 属性`,
        hints: HINTS,
      };
  }
  if (/换成|替换为|替换成|改用|物料改为/.test(text)) {
    if (!target) return needTarget();
    const m = text.match(
      /(?:换成|替换为|替换成|改用|物料改为)\s*[「“"']?([A-Za-z0-9][A-Za-z0-9-]{2,}|[\u4e00-\u9fa5A-Za-z0-9]{2,20})[」”"']?/
    );
    const q = m ? m[1].trim() : '';
    if (!q) return fail('请提供要更换的物料编码（如 M-BACK-02）或物料名称关键词。');
    const items = version.items.filter((it) => it.enabled);
    let found = items.find((it) => it.sku.toLowerCase() === q.toLowerCase());
    if (!found)
      found = items
        .filter((it) => it.name.includes(q) || q.includes(it.name))
        .sort((a, b) => b.name.length - a.name.length)[0];
    if (!found) return fail(`当前价格表（V${version.version}）中未找到匹配「${q}」的物料，请检查物料编码或名称。`);
    if (found.sku === target.materialSku)
      return fail(`「${target.name}」当前已使用 ${found.sku}（${found.name}），无需重复更换。`);
    return {
      ok: true,
      action: { type: 'swap_material', targetId: target.id, sku: found.sku },
      summary: `「${target.name}」物料由 ${target.materialSku} 更换为 ${found.sku}（${found.name}，${found.unit}）`,
      hints: HINTS,
    };
  }

  // 4.3 移动
  if (/移动|挪|移[左右上下]|向[左右上下]/.test(text)) {
    if (!target) return needTarget();
    const mv = text.match(
      new RegExp(`(?:向|往|朝)?\\s*([左右上下])\\s*(?:移动|挪动|挪|移)?\\s*${NUM_RE}\\s*(?:米|m|M)`)
    );
    if (!mv) return fail('请写明方向与距离，例如"花艺台向右移动 0.5 米"。');
    const dist = parseNum(mv[2]);
    if (dist === null || dist <= 0 || dist > 60) return fail('移动距离需在 0–60 米之间。');
    const dx = mv[1] === '左' ? -dist : mv[1] === '右' ? dist : 0;
    const dy = mv[1] === '上' ? -dist : mv[1] === '下' ? dist : 0;
    return {
      ok: true,
      action: { type: 'move_point', targetId: target.id, dx, dy },
      summary: `「${target.name}」向${mv[1]}移动 ${dist} 米`,
      hints: HINTS,
    };
  }

  // 4.4 旋转
  if (/旋转|转\s*-?\d+\s*度/.test(text)) {
    if (!target) return needTarget();
    const rt = text.match(new RegExp(`(?:旋转|转)\\s*${NUM_RE}\\s*度`));
    const deg = rt ? parseNum(rt[1]) : null;
    if (deg === null || Math.abs(deg) > 360) return fail('旋转角度需在 -360° 到 360° 之间。');
    return {
      ok: true,
      action: { type: 'rotate_point', targetId: target.id, deg },
      summary: `「${target.name}」旋转 ${deg}°`,
      hints: HINTS,
    };
  }

  // 4.5 数量
  const qm = text.match(
    new RegExp(
      `(?:加到|增加到|增至|改为|改成|数量(?:改为|调整为|设为|为|是|：|:)?|要|需要|来)\\s*${NUM_RE}\\s*(?:个|套|台|项|张|把|组|件)`
    )
  );
  if (qm) {
    if (!target) return needTarget();
    const q = parseNum(qm[1]);
    if (q === null || !Number.isInteger(q) || q < 1 || q > 200) return fail('数量需为 1–200 的整数。');
    return {
      ok: true,
      action: { type: 'qty_point', targetId: target.id, qty: q },
      summary: `「${target.name}」数量改为 ${q}`,
      hints: HINTS,
    };
  }

  // 4.6 规格尺寸
  const dimHint = /加宽|宽度|宽/.test(text)
    ? 'w'
    : /加深|深度|深/.test(text)
      ? 'd'
      : /加高|高度|高/.test(text)
        ? 'h'
        : null;
  if (dimHint) {
    if (!target) return needTarget();
    const dm = text.match(
      new RegExp(
        `${dimHint === 'w' ? '宽' : dimHint === 'd' ? '深' : '高'}(?:度)?\\s*(?:加到|增加到|改为|改成|调整为|设为|为|到|：|:)?\\s*${NUM_RE}\\s*(?:米|m|M)?`
      )
    );
    const v = dm ? parseNum(dm[1]) : null;
    if (v === null || v <= 0) return fail('请写明目标尺寸，例如"主舞台加宽到 8 米"。');
    if (dimHint === 'w' && (v < 0.2 || v > 80)) return fail('宽度需在 0.2–80 米之间。');
    if (dimHint === 'd' && (v < 0.2 || v > 80)) return fail('深度需在 0.2–80 米之间。');
    if (dimHint === 'h' && (v < 0.05 || v > 15)) return fail('高度需在 0.05–15 米之间。');
    const dimLabel = dimHint === 'w' ? '宽度' : dimHint === 'd' ? '深度' : '高度';
    return {
      ok: true,
      action: { type: 'resize_point', targetId: target.id, dim: dimHint, value: Math.round(v * 1000) / 1000 },
      summary: `「${target.name}」${dimLabel}调整为 ${v} 米`,
      hints: HINTS,
    };
  }

  return fail('暂时没看懂这条指令。可以试试下面的示例，或到对应标签页直接编辑。', HINTS);
}

/** 应用补丁（纯函数式：返回新项目，不改入参）。调用方负责压入撤销栈。 */
export function applyCommand(project: Project, action: CommandAction, version: PriceTableVersion): AppliedCommand {
  let next: Project = JSON.parse(JSON.stringify(project)) as Project;
  const changes: string[] = [];
  const findPt = (id: string) => next.points.find((p) => p.id === id);

  switch (action.type) {
    case 'scene':
      if (!next.points.length)
        next.points = generatePointsFromTemplate(next.templateKey, next.venue.boundary, next.brief).filter((p) =>
          version.items.some((it) => it.enabled && it.sku === p.materialSku)
        );
      if (action.style) next.brief.style = action.style;
      if (action.night !== undefined) next.night = action.night;
      for (const edit of action.edits) {
        const parsed = parseCommand(edit, next, version);
        if (
          !parsed.action ||
          !['resize_point', 'qty_point', 'rotate_point', 'move_point', 'add', 'appearance', 'swap_material'].includes(
            parsed.action.type
          )
        )
          throw new Error('无法应用「' + edit + '」，本次布置未更改。请分条输入。');
        const result = applyCommand(next, parsed.action, version);
        next = result.project;
        changes.push(parsed.summary);
      }
      changes.push(`${next.points.length} 个点位 · ${next.night ? '夜景' : '日景'}`);
      break;
    case 'add': {
      const item = version.items.find((i) => i.sku === action.sku && i.enabled);
      if (!item) throw new Error('物料未启用');
      next.points.push(newPoint(item, next, action.qty));
      changes.push('点位、清单与报价已同步');
      break;
    }
    case 'appearance': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('点位已删除');
      Object.assign(p, action.patch);
      break;
    }
    case 'resize_point': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('目标点位不存在（可能已被删除）');
      const label = action.dim === 'w' ? '宽度' : action.dim === 'd' ? '深度' : '高度';
      changes.push(`「${p.name}」${label}：${p.spec[action.dim]}m → ${action.value}m`);
      p.spec[action.dim] = action.value;
      break;
    }
    case 'qty_point': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('目标点位不存在（可能已被删除）');
      changes.push(`「${p.name}」数量：${p.qty} → ${action.qty}`);
      p.qty = action.qty;
      break;
    }
    case 'rotate_point': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('目标点位不存在（可能已被删除）');
      changes.push(`「${p.name}」旋转：${p.rotation}° → ${action.deg}°`);
      p.rotation = action.deg;
      break;
    }
    case 'move_point': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('目标点位不存在（可能已被删除）');
      changes.push(
        `「${p.name}」位置：(${p.x}, ${p.y}) → (${Math.round((p.x + action.dx) * 1000) / 1000}, ${Math.round((p.y + action.dy) * 1000) / 1000})`
      );
      p.x = Math.round((p.x + action.dx) * 1000) / 1000;
      p.y = Math.round((p.y + action.dy) * 1000) / 1000;
      break;
    }
    case 'swap_material': {
      const p = findPt(action.targetId);
      if (!p) throw new Error('目标点位不存在（可能已被删除）');
      const item = version.items.find((it) => it.sku === action.sku);
      if (!item) throw new Error(`价格表中不存在物料 ${action.sku}`);
      changes.push(`「${p.name}」物料：${p.materialSku} → ${item.sku}（${item.name}）`);
      p.materialSku = item.sku;
      p.source = '对话改稿';
      break;
    }
    case 'remove_point': {
      const idx = next.points.findIndex((p) => p.id === action.targetId);
      if (idx < 0) throw new Error('目标点位不存在（可能已被删除）');
      const [removed] = next.points.splice(idx, 1);
      changes.push(`删除点位「${removed.name}」（${removed.zone}）`);
      break;
    }
    case 'discount': {
      changes.push(
        `折扣方式：${next.discountType}${next.discountValue ? ' / ' + next.discountValue : ''} → ${action.discountType}${action.discountValue ? ' / ' + action.discountValue : ''}`
      );
      next.discountType = action.discountType;
      next.discountValue = action.discountValue;
      break;
    }
    case 'budget': {
      const old = next.brief.budget || '未设置';
      changes.push(`预算上限：${old} → ${action.value || '不设上限'}`);
      next.brief.budget = action.value;
      next.brief.sourceMap = { ...next.brief.sourceMap, budget: 'manual' };
      if (next.plan) next.plan = refreshUnderstanding(next.plan, next.brief);
      break;
    }
    case 'rename_theme': {
      changes.push(`方案主题：「${next.plan ? next.plan.themeTitle : '（未生成）'}」 → 「${action.themeTitle}」`);
      if (next.plan) next.plan.themeTitle = action.themeTitle;
      break;
    }
    default:
      throw new Error('不支持的指令类型');
  }
  next.updatedAt = new Date().toISOString();
  return { project: next, changes };
}
