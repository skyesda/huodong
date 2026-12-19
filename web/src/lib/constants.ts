import type {
  AssetSourceType,
  Category,
  DiscountType,
  EventType,
  ProjectStatus,
  RenderProvider,
  RenderRegion,
  StyleKey,
  Unit,
  VenueType,
} from '../types';

export const EVENT_TYPES: Array<{ value: EventType; label: string }> = [
  { value: 'opening', label: '开幕式' },
  { value: 'annual', label: '年会' },
  { value: 'store_opening', label: '开业' },
  { value: 'anniversary', label: '周年庆' },
  { value: 'launch', label: '发布会' },
  { value: 'market', label: '市集' },
  { value: 'other', label: '其他' },
];

export const STYLES: Array<{ value: StyleKey; label: string; palette: [string, string, string]; desc: string }> = [
  { value: 'grand', label: '庄重大气', palette: ['#7A1F1F', '#C9A227', '#F5EBDC'], desc: '红金主视觉 · 对称仪典感' },
  { value: 'festive', label: '喜庆红金', palette: ['#B3261E', '#E7A33E', '#FFF1D6'], desc: '高饱和红金 · 热烈氛围' },
  { value: 'tech', label: '科技蓝白', palette: ['#123C69', '#2E86C1', '#E8F1F8'], desc: '冷蓝光束 · 线性灯带' },
  { value: 'fresh', label: '文艺清新', palette: ['#2F6B4F', '#D9A441', '#F4F1E6'], desc: '木质花艺 · 自然留白' },
  { value: 'minimal', label: '简约现代', palette: ['#2B2B2B', '#B8B2A6', '#F2F1EE'], desc: '黑白灰 · 几何构成' },
  { value: 'custom', label: '自定义', palette: ['#1F4E8C', '#E0642A', '#F5F7FA'], desc: '自定义风格倾向' },
];

export const VENUE_TYPES: Array<{ value: VenueType; label: string }> = [
  { value: 'indoor', label: '室内' },
  { value: 'outdoor', label: '户外' },
];

export const SOURCE_TYPES: Array<{ value: AssetSourceType; label: string }> = [
  { value: 'self_shot', label: '自拍（SAIG 会场）' },
  { value: 'public_licensed', label: '公开授权图片' },
  { value: 'self_drawn', label: '自绘' },
  { value: 'sample', label: '示例' },
  { value: 'owned', label: '自有' },
];

export const SOURCE_TYPE_LABEL: Record<AssetSourceType, string> = {
  self_shot: '自拍（SAIG 会场）',
  public_licensed: '公开授权图片',
  self_drawn: '自绘',
  sample: '示例',
  owned: '自有',
};

export const UNITS: Unit[] = ['㎡', 'm', '个', '套', '台', '项'];
export const CATEGORIES: Array<{ value: Category; label: string }> = [
  { value: 'material', label: '物料' },
  { value: 'labor', label: '人工' },
  { value: 'transport', label: '运输' },
];
export const CATEGORY_LABEL: Record<Category, string> = { material: '物料', labor: '人工', transport: '运输' };

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  DRAFT: '草稿',
  BRIEF_CONFIRMED: '已确认需求',
  CALIBRATED: '待生成',
  GENERATING: '生成中',
  EDITING: '待编辑',
  EXPORTED: '已导出',
  FAILED: '生成失败',
};

export const STATUS_TONE: Record<ProjectStatus, 'neutral' | 'info' | 'warn' | 'success' | 'danger'> = {
  DRAFT: 'neutral',
  BRIEF_CONFIRMED: 'info',
  CALIBRATED: 'info',
  GENERATING: 'warn',
  EDITING: 'info',
  EXPORTED: 'success',
  FAILED: 'danger',
};

export const UNIT_OPTIONS: Array<{ value: Unit; label: string; measure: 'area' | 'length' | 'count' }> = [
  { value: '㎡', label: '㎡（按面积计价）', measure: 'area' },
  { value: 'm', label: 'm（长度：W×数量）', measure: 'length' },
  { value: '个', label: '个（计数）', measure: 'count' },
  { value: '套', label: '套（计数）', measure: 'count' },
  { value: '台', label: '台（计数）', measure: 'count' },
  { value: '项', label: '项（计数）', measure: 'count' },
];

export const UNIT_MEASURE: Record<Unit, 'area' | 'length' | 'count'> = {
  '㎡': 'area',
  m: 'length',
  个: 'count',
  套: 'count',
  台: 'count',
  项: 'count',
};

export const DISCOUNT_LABEL: Record<DiscountType, string> = {
  none: '无折扣',
  percent: '比例折扣（%）',
  fixed: '立减（元）',
};

export const RENDER_PROVIDER_LABEL: Record<RenderProvider, string> = {
  preset: '预置示意（未调用模型）',
  cloud_image: '云端图像',
  comfyui: 'ComfyUI 本地',
};

export const RENDER_REGIONS: Array<{ value: RenderRegion; label: string; prompt: string }> = [
  { value: 'stage', label: '主舞台', prompt: '主舞台与主背景板正面视角，包含舞台台阶、灯光与地台' },
  { value: 'entrance', label: '入口与签到区', prompt: '场地入口拱门与签到台区域，包含指引立牌与迎宾动线' },
  { value: 'group', label: '合影与整体', prompt: '合影区与全场鸟瞰透视，展示整体风格、色系与氛围' },
];

export const RENDER_CAPTION = '效果示意图（AI 生成），非实景，最终以实际搭建为准';
export const WATERMARK_TEXT = '示意 · AI 生成效果图';
export const WATERMARK_META = 'AIGC=1;Watermark=示意;Provider=';

export const ZONES_DEFAULT = [
  '主舞台区',
  '签到区',
  '嘉宾席区',
  '合影区',
  '动线指引区',
  '展示区',
  '花艺区',
  '入口区',
  '市集摊位区',
];

export const ICON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'stage', label: '舞台' },
  { value: 'backdrop', label: '背景板' },
  { value: 'desk', label: '签到台/桌' },
  { value: 'arch', label: '拱门' },
  { value: 'sign', label: '指引牌' },
  { value: 'flower', label: '花艺' },
  { value: 'furniture', label: '桌椅/嘉宾席' },
  { value: 'booth', label: '摊位' },
  { value: 'light', label: '灯具' },
  { value: 'truss', label: '桁架' },
  { value: 'lectern', label: '致辞台' },
  { value: 'upright', label: '桁架立柱' },
  { value: 'chair', label: '座椅' },
  { value: 'table', label: '长桌' },
  { value: 'sofa', label: '沙发' },
  { value: 'panel', label: '造型板' },
  { value: 'step', label: '台阶' },
  { value: 'rail', label: '护栏' },
  { value: 'balloon', label: '气球花柱' },
  { value: 'carpet', label: '地面装饰' },
  { value: 'other', label: '其他' },
];

export const CODE_LIMIT_WORDS = [
  '最佳',
  '最好',
  '最强',
  '最优',
  '最低价',
  '最先进',
  '最高级',
  '第一品牌',
  '全国第一',
  '世界第一',
  '全网第一',
  '唯一',
  '顶级',
  '国家级',
  '世界级',
  '100%',
  '绝对',
  '史无前例',
  '空前绝后',
  '万能',
  '极致',
  '独家',
];

export const STORAGE_KEY = 'eventdraft.v1.state';
export const DB_NAME = 'eventdraft.v1';
export const DB_STORE = 'assets';

export const DEFAULT_BUDGET = '30000.00';
export const MONEY_MAX_UPPER_CENTS = 99999999999n; // 999,999,999.99 元
export const MAX_POINTS = 500;
export const LOW_HEADCOUNT = 30;
export const DEFAULT_HEADCOUNT = 120;

export function uid(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 8);
  const t = Date.now().toString(36).slice(-4);
  return `${prefix}_${t}${rnd}`;
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function fmtDateCompact(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '20261219';
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${pad2(m)}:${pad2(r)}`;
}

export function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 30) || '未命名项目'
  );
}

export function eventTypeLabel(t: EventType): string {
  return EVENT_TYPES.find((e) => e.value === t)?.label ?? '其他';
}

export function styleMeta(key: StyleKey) {
  return STYLES.find((s) => s.value === key) ?? STYLES[0];
}
