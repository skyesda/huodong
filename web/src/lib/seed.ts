// 预置演示数据：一个示例价格表 + 两个完整演示项目（含底图、效果图、快照、Job 记录）
import type {
  Brief,
  FeeRow,
  JobStage,
  JobState,
  PointItem,
  PriceTable,
  Project,
  RenderItem,
  RenderRegion,
  SnapshotItem,
} from '../types';
import { RENDER_CAPTION, RENDER_REGIONS, uid } from './constants';
import { createSeedPriceTable } from './priceSeed';
import { getTemplate, buildVenueFromTemplate, generatePointsFromTemplate } from './layoutTemplates';
import { composePlan } from './planDoc';
import { buildDemoPlanSvg, buildPromptDigest, generateRenderSvg, regionLabelOf } from './presetRender';
import { idbPutAsset } from './assets';
import { rasterizeSvgToPng, stampAigcMeta, selfCheckRenderPng } from './watermark';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const STAGE_META: Array<{ key: string; label: string; ms: number; fallback?: string }> = [
  { key: 'parse', label: '需求解析', ms: 420 },
  { key: 'layout', label: '空间排布与 3D 建模', ms: 680 },
  { key: 'geometry', label: '几何校验', ms: 360 },
  { key: 'plan', label: '方案文案生成', ms: 820 },
  { key: 'render', label: '效果示意图生成', ms: 1680, fallback: '预置示意（未调用模型）' },
  { key: 'bom', label: '物料清单派生', ms: 300 },
  { key: 'quote', label: '报价计算', ms: 280 },
  { key: 'reconcile', label: '对账校验', ms: 220 },
];

export function makeStageList(): JobStage[] {
  return STAGE_META.map((s) => ({ key: s.key, label: s.label, status: 'PENDING' as const, durationMs: 0 }));
}

export const STAGE_LABELS: Record<string, string> = Object.fromEntries(STAGE_META.map((s) => [s.key, s.label]));

function doneJob(startedAt: string, endedAt: string): JobState {
  return {
    id: `job_${uid('seed').slice(-6)}`,
    startedAt,
    endedAt,
    status: 'DONE',
    stages: STAGE_META.map((s) => ({
      key: s.key,
      label: s.label,
      status: 'DONE' as const,
      durationMs: s.ms,
      fallback: s.fallback,
    })),
  };
}

export interface SeedBundle {
  priceTable: PriceTable;
  projects: Project[];
}

interface DemoSpec {
  tag: 'demo1' | 'demo2';
  code: string;
  templateKey: string;
  brief: Brief;
  fees: FeeRow[];
  createdAt: string;
  jobStart: string;
  jobEnd: string;
  renderAt: string;
  planLabel: string;
}

function fee(
  id: string,
  category: 'labor' | 'transport',
  name: string,
  spec: string,
  unit: FeeRow['unit'],
  qty: string,
  unitPrice: string,
  remark = ''
): FeeRow {
  return { id, category, name, spec, unit, qty, unitPrice, remark };
}

const DEMO1_BRIEF: Brief = {
  eventType: 'opening',
  headcount: 160,
  budget: '30000.00',
  date: '2026-12-28',
  style: 'grand',
  venueType: 'indoor',
  clientName: '滨江新区管委会',
  special: '领导致辞台需预留 4 个话筒位；主背景板不得出现广告极限词',
  rawText:
    '滨江新区市民中心开幕式，12 月 28 日上午举行，预计 160 人参加，室内多功能厅约 18×12 米。风格要庄重大气、红金主视觉，预算 3 万元以内。领导致辞台需预留 4 个话筒位，主背景板不得出现广告极限词。',
  projectName: '滨江新区市民中心 · 开幕式布置',
  confirmed: true,
  sourceMap: {
    eventType: 'ai',
    headcount: 'ai',
    budget: 'ai',
    date: 'ai',
    style: 'ai',
    venueType: 'ai',
    clientName: 'ai',
    special: 'ai',
    projectName: 'manual',
  },
};

const DEMO2_BRIEF: Brief = {
  eventType: 'store_opening',
  headcount: 300,
  budget: '45000.00',
  date: '2027-01-08',
  style: 'festive',
  venueType: 'outdoor',
  clientName: '光谷里商业管理',
  special: '广场风力较大，背景板需加重配重；夜间延续至 21:00 需考虑照明',
  rawText:
    '光谷里户外开业嘉年华，2027 年 1 月 8 日，户外广场约 24×16 米，预计 300 人。要喜庆红金、热闹开业氛围，预算 4.5 万元。广场风力较大，背景板需加重配重；夜间延续至 21:00 需考虑照明。',
  projectName: '光谷里 · 户外开业嘉年华',
  confirmed: true,
  sourceMap: {
    eventType: 'ai',
    headcount: 'ai',
    budget: 'ai',
    date: 'ai',
    style: 'ai',
    venueType: 'ai',
    clientName: 'ai',
    special: 'ai',
    projectName: 'manual',
  },
};

const DEMOS: DemoSpec[] = [
  {
    tag: 'demo1',
    code: 'ED-20261219-001',
    templateKey: 'opening_indoor',
    brief: DEMO1_BRIEF,
    fees: [
      fee(
        'fee_demo1_1',
        'labor',
        '布展人工（进场搭建 + 撤场）',
        '8 人 × 1 天',
        '项',
        '1',
        '1800.00',
        '含夜间加班 2 小时'
      ),
      fee('fee_demo1_2', 'labor', '灯光音响技术值守', '1 人 × 1 场', '项', '1', '800.00', '含开幕式全程值守'),
      fee('fee_demo1_3', 'transport', '物料往返运输（市区）', '4.2m 厢货 × 1 车次', '项', '1', '600.00', '含装卸'),
    ],
    createdAt: '2026-12-18T10:12:00.000+08:00',
    jobStart: '2026-12-18T10:14:02.000+08:00',
    jobEnd: '2026-12-18T10:14:09.000+08:00',
    renderAt: '2026-12-18T10:14:06.000+08:00',
    planLabel: '初始生成快照（开幕式 · 室内会场）',
  },
  {
    tag: 'demo2',
    code: 'ED-20261219-002',
    templateKey: 'opening_outdoor',
    brief: DEMO2_BRIEF,
    fees: [
      fee('fee_demo2_1', 'labor', '布展人工（进场搭建 + 撤场）', '10 人 × 1 天', '项', '1', '1800.00', '含夜间撤场'),
      fee('fee_demo2_2', 'labor', '现场统筹督导', '1 人 × 1 场', '项', '1', '1200.00', '全程驻场'),
      fee('fee_demo2_3', 'transport', '物料往返运输（市区）', '4.2m 厢货 × 1 车次', '项', '1', '600.00', '含装卸'),
      fee('fee_demo2_4', 'transport', '户外配重块专项运输', '小货车 × 1 车次', '项', '1', '500.00', '配重块单独运输'),
    ],
    createdAt: '2026-12-18T14:40:00.000+08:00',
    jobStart: '2026-12-18T14:42:10.000+08:00',
    jobEnd: '2026-12-18T14:42:20.000+08:00',
    renderAt: '2026-12-18T14:42:17.000+08:00',
    planLabel: '初始生成快照（开幕式/开业 · 户外广场）',
  },
];

async function buildDemoProject(spec: DemoSpec, priceTableId: string): Promise<Project> {
  const tpl = getTemplate(spec.templateKey);
  const boundary: Array<[number, number]> = [
    [0, 0],
    [tpl.refW, 0],
    [tpl.refW, tpl.refH],
    [0, tpl.refH],
  ];
  const planW = 1600;
  const planH = Math.round((1600 * tpl.refH) / tpl.refW);
  const planAssetId = `asset_plan_${spec.tag}`;
  const planPng = await rasterizeSvgToPng(buildDemoPlanSvg(tpl), planW, planH);
  await idbPutAsset(planAssetId, planPng);

  const venue = buildVenueFromTemplate(tpl, boundary, planAssetId, planW, planH);
  venue.calibration = {
    p1: [0, 0],
    p2: [planW, 0],
    lengthM: tpl.refW,
    pxPerMeter: planW / tpl.refW,
    check: { p1: [0, 0], p2: [planW / 2, 0], lengthM: tpl.refW / 2, deviation: 0 },
  };

  const rawPoints = generatePointsFromTemplate(tpl.key, boundary, spec.brief);
  const ids = new Map(rawPoints.map((p, i) => [p.id, `pt_${spec.tag}_${String(i + 1).padStart(2, '0')}`]));
  const points: PointItem[] = rawPoints.map((p) => ({
    ...p,
    id: ids.get(p.id)!,
    rigId: p.rigId ? ids.get(p.rigId) : undefined,
  }));
  const plan = composePlan(spec.brief, points, tpl.label);

  // 预置效果图（preset 提供方：未调用模型；烧录徽章 + PNG tEXt 元数据 AIGC=1）
  const renders: RenderItem[] = [];
  for (let i = 0; i < RENDER_REGIONS.length; i++) {
    const r = RENDER_REGIONS[i];
    const region: RenderRegion = r.value;
    const svg = generateRenderSvg(spec.brief, region);
    const raw = await rasterizeSvgToPng(svg, 1600, 900);
    const png = stampAigcMeta(raw, 'preset');
    const check = await selfCheckRenderPng(png);
    if (!check.pass) {
      // 若预置效果图未通过标识自检，则删除素材、不写入演示渲染，保证“无标识不交付”
      console.warn(`[seed] 预置效果图 ${region} 自检未通过：${check.note}`);
      continue;
    }
    const assetId = `asset_render_${spec.tag}_${region}`;
    await idbPutAsset(assetId, png);
    renders.push({
      id: `rn_${spec.tag}_${region}`,
      region,
      regionLabel: regionLabelOf(region),
      assetId,
      provider: 'preset',
      aigc: true,
      watermarked: true,
      caption: RENDER_CAPTION,
      promptDigest: buildPromptDigest(spec.brief, region),
      createdAt: spec.renderAt,
      durationMs: 1400 + i * 620,
    });
  }

  const job = doneJob(spec.jobStart, spec.jobEnd);
  const project: Project = {
    id: `proj_${spec.tag}`,
    code: spec.code,
    name: spec.brief.projectName,
    createdAt: spec.createdAt,
    updatedAt: spec.jobEnd,
    status: 'EDITING',
    version: 1,
    brief: clone(spec.brief),
    planAssetId,
    photoAssetIds: [],
    assets: [
      {
        id: planAssetId,
        kind: 'plan',
        name: `平面图_${spec.brief.projectName}_示例自绘.png`,
        mime: 'image/png',
        size: Math.round((planPng.length * 3) / 4),
        width: planW,
        height: planH,
        sourceType: 'self_drawn',
        sourceNote: '系统预置示例平面图（自绘模板底图，仅用于演示）',
        createdAt: spec.createdAt,
      },
    ],
    venue: { ...venue, planAssetId, imageWidthPx: planW, imageHeightPx: planH },
    points,
    plan,
    bomRemarks: {},
    feeRows: clone(spec.fees),
    discountType: 'none',
    discountValue: '',
    priceTableId,
    quoteVersionMode: 'latest',
    renders,
    renderRegions: RENDER_REGIONS.map((r) => r.value),
    generateStartedAt: spec.jobStart,
    generatedAt: spec.jobEnd,
    job,
    exports: [],
    snapshots: [],
    templateKey: tpl.key,
  };

  const snapshot: SnapshotItem = {
    id: `snap_${spec.tag}_initial`,
    label: spec.planLabel,
    trigger: 'generate',
    at: spec.jobEnd,
    project: clone(project),
  };
  project.snapshots = [snapshot];
  return project;
}

/** 构建完整演示数据（首次进入或重置演示时调用） */
export async function buildDemoSeed(): Promise<SeedBundle> {
  const priceTable = createSeedPriceTable();
  // 固定价格表 id，保证重复初始化时演示项目引用一致（仅本次会话内有效，持久化后以存储为准）
  priceTable.id = 'pt_seed_2026';
  const projects: Project[] = [];
  for (const spec of DEMOS) {
    const p = await buildDemoProject(spec, priceTable.id);
    projects.push(p);
  }
  return { priceTable, projects };
}

export const DEMO_PROJECT_COUNT = DEMOS.length;
