// 全局应用状态（zustand）：本地优先，localStorage 持久化 + 运行期撤销/重做栈
import { create } from 'zustand';
import type {
  AppSettings,
  AssetMeta,
  FeeRow,
  ImageSettings,
  JobStage,
  JobState,
  LlmSettings,
  LogEntry,
  PriceItem,
  PriceTable,
  Project,
  RenderItem,
  RenderRegion,
  SnapshotItem,
} from '../types';
import { RENDER_CAPTION, RENDER_REGIONS, STORAGE_KEY, nowISO, uid } from '../lib/constants';
import { toMoneyStr } from '../lib/money';
import { createSeedPriceTable, cloneItems, currentVersionOf } from '../lib/priceSeed';
import {
  buildVenueFromTemplate,
  ensureTemplateKey,
  generatePointsFromTemplate,
  getTemplate,
  newProjectCode,
  recommendTemplate,
} from '../lib/layoutTemplates';
import { composePlan } from '../lib/planDoc';
import { validateLayout } from '../lib/geometry';
import { computeQuote, quoteContextFor } from '../lib/quote';
import { applyCommand, parseCommand } from '../lib/commands';
import { buildPromptDigest, generateRenderSvg, regionLabelOf } from '../lib/presetRender';
import { rasterizeSvgToPng, selfCheckRenderPng, stampAigcMeta } from '../lib/watermark';
import { idbDeleteAsset, idbPutAsset } from '../lib/assets';
import { buildDemoSeed, makeStageList } from '../lib/seed';
import { arrange } from '../lib/arrange';
import { followRig } from '../scene/layout';

export type ToastKind = 'success' | 'error' | 'info' | 'warn';
export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'primary' | 'danger';
}
export interface ConfirmRequest extends ConfirmOptions {
  id: string;
}

export interface UpdateProjectOptions {
  followRig?: boolean;
  /** 是否写入撤销栈，默认 true */
  history?: boolean;
  /** 是否自动刷新 updatedAt，默认 true */
  touch?: boolean;
}

export interface DialogCommandResult {
  showScene?: boolean;
  ok: boolean;
  summary: string;
  error?: string;
  changes?: string[];
}

export interface SavePriceTableInput {
  name?: string;
  taxRate: string;
  items: PriceItem[];
  note?: string;
  changeSummary?: string;
}

export interface CreateDraftInput {
  brief: Project['brief'];
  templateKey: string;
  planAssetId: string;
  planMeta: AssetMeta;
  photoMetas: AssetMeta[];
  boundary: Array<[number, number]>;
  imageWidthPx: number;
  imageHeightPx: number;
  calibration: NonNullable<Project['venue']['calibration']>;
  feeRows: FeeRow[];
  renderRegions?: RenderRegion[];
}

export interface AppState {
  hydrated: boolean;
  projects: Project[];
  priceTables: PriceTable[];
  settings: AppSettings;
  logs: LogEntry[];
  /** 运行期（不持久化） */
  toasts: ToastItem[];
  confirmReq: ConfirmRequest | null;
  undoStacks: Record<string, Project[]>;
  redoStacks: Record<string, Project[]>;

  initApp: () => Promise<void>;
  addToast: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  askConfirm: (opts: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;
  addLog: (level: LogEntry['level'], scope: string, message: string) => void;
  clearLogs: () => void;

  createProjectFromDraft: (input: CreateDraftInput) => Project;
  addProject: (project: Project) => void;
  updateProject: (id: string, updater: (draft: Project) => Project | void, opts?: UpdateProjectOptions) => void;
  commitProject: (id: string, before: Project, next: Project) => void;
  undo: (id: string) => void;
  redo: (id: string) => void;
  clearHistory: (id: string) => void;
  duplicateProject: (id: string) => string | null;
  deleteProject: (id: string) => void;

  generateProject: (id: string, opts?: { templateKey?: string; regenerateRenders?: boolean }) => Promise<boolean>;
  generateRender: (id: string, region: RenderRegion) => Promise<RenderItem | null>;
  applyDialogCommand: (id: string, raw: string) => DialogCommandResult;
  commitExport: (id: string, nextProject: Project) => void;

  savePriceTable: (id: string, input: SavePriceTableInput) => number;
  updateSettings: (patch: {
    llm?: Partial<LlmSettings>;
    image?: Partial<ImageSettings>;
    clientNameDefault?: string;
  }) => void;
  reseedDemo: () => Promise<void>;
}

const MAX_SNAPSHOTS = 6;
const MAX_EXPORTS = 20;
const MAX_UNDO = 30;
const MAX_LOGS = 200;

const DEFAULT_SETTINGS: AppSettings = {
  llm: { mode: 'rule', baseUrl: '', model: '', apiKey: '' },
  image: { mode: 'preset', baseUrl: '', model: '', apiKey: '', comfyUrl: '', comfyWorkflow: '' },
  clientNameDefault: '',
};

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeSnapshot(project: Project, label: string, trigger: string, at: string): SnapshotItem {
  const stripped: Project = { ...clone(project), snapshots: [], updatedAt: at };
  return { id: uid('snap'), label, trigger, at, project: stripped };
}

function defaultPriceTableOf(state: Pick<AppState, 'priceTables'>): PriceTable | undefined {
  return state.priceTables.find((t) => t.isDefault) ?? state.priceTables[0];
}

// 确认弹窗的 Promise 回收器（运行期）
const confirmResolvers = new Map<string, (ok: boolean) => void>();

function schedulePersist(state: AppState): void {
  if (!state.hydrated) return;
  if (saveTimer !== undefined) {
    window.clearTimeout(saveTimer);
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    persistNow();
  }, 150);
}

let saveTimer: number | undefined;

export function persistNow(): boolean {
  const state = useAppStore.getState();
  if (!state.hydrated) return false;
  try {
    const payload = {
      projects: state.projects,
      priceTables: state.priceTables,
      settings: state.settings,
      logs: state.logs,
      savedAt: nowISO(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (e) {
    console.warn('[store] 本地存储写入失败（可能超出配额）', e);
    return false;
  }
}

window.addEventListener('pagehide', () => {
  if (saveTimer !== undefined) persistNow();
});

// 仅更新仍由模板管理的段落，保留设计师手工撰写的内容。
function syncPlan(before: Project, next: Project) {
  if (!before.plan || !next.plan || next.status === 'GENERATING') return;
  const styleChanged = before.brief.style !== next.brief.style;
  if (
    !styleChanged &&
    JSON.stringify(before.brief.creative) === JSON.stringify(next.brief.creative) &&
    JSON.stringify(before.points) === JSON.stringify(next.points)
  )
    return;
  const make = (p: Project) => composePlan(p.brief, p.points, getTemplate(p.templateKey).label);
  const prev = make(before);
  const fresh = make(next);
  for (const k of ['zones', 'points', 'theme', 'understanding', 'craft'] as const) {
    if (next.plan.sections[k] === prev.sections[k]) next.plan.sections[k] = fresh.sections[k];
  }
  if (next.plan.themeTitle === prev.themeTitle) next.plan.themeTitle = fresh.themeTitle;
  next.plan.updatedAt = nowISO();
}

let initPromise: Promise<void> | null = null;

export const useAppStore = create<AppState>()((set, get) => ({
  hydrated: false,
  projects: [],
  priceTables: [],
  settings: DEFAULT_SETTINGS,
  logs: [],
  toasts: [],
  confirmReq: null,
  undoStacks: {},
  redoStacks: {},

  initApp: () => {
    if (get().hydrated) return Promise.resolve();
    if (initPromise) return initPromise;
    initPromise = (async () => {
      // 1) 尝试读取本地持久化数据
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            projects?: Project[];
            priceTables?: PriceTable[];
            settings?: Partial<AppSettings>;
            logs?: LogEntry[];
          };
          if (Array.isArray(parsed.projects) && Array.isArray(parsed.priceTables) && parsed.priceTables.length > 0) {
            const s = parsed.settings ?? {};
            set({
              projects: parsed.projects,
              priceTables: parsed.priceTables,
              settings: {
                llm: { ...DEFAULT_SETTINGS.llm, ...(s.llm ?? {}) },
                image: { ...DEFAULT_SETTINGS.image, ...(s.image ?? {}) },
                clientNameDefault: s.clientNameDefault ?? '',
              },
              logs: Array.isArray(parsed.logs) ? parsed.logs : [],
              hydrated: true,
            });
            return;
          }
        }
      } catch (e) {
        console.warn('[store] 本地数据读取失败，将重新初始化演示数据', e);
      }

      // 2) 无数据：生成演示种子（价格表 + 2 个演示项目 + IDB 素材）
      try {
        const bundle = await buildDemoSeed();
        set({
          priceTables: [bundle.priceTable],
          projects: bundle.projects,
          settings: DEFAULT_SETTINGS,
          logs: [
            {
              id: uid('log'),
              at: nowISO(),
              level: 'info',
              scope: 'seed',
              message: `已初始化演示数据：价格表「${bundle.priceTable.name}」与 ${bundle.projects.length} 个演示项目`,
            },
          ],
          hydrated: true,
        });
        persistNow();
      } catch (e) {
        console.error('[store] 演示数据初始化失败', e);
        const fallback = createSeedPriceTable();
        fallback.id = 'pt_seed_2026';
        set({
          priceTables: [fallback],
          projects: [],
          settings: DEFAULT_SETTINGS,
          hydrated: true,
          logs: [
            {
              id: uid('log'),
              at: nowISO(),
              level: 'error',
              scope: 'seed',
              message: `演示数据初始化失败：${errMsg(e)}（已回退为空工作区）`,
            },
          ],
        });
        persistNow();
      }
    })();
    return initPromise;
  },

  addToast: (message, kind = 'info') => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  askConfirm: (opts) => {
    return new Promise<boolean>((resolve) => {
      const id = uid('cfm');
      confirmResolvers.set(id, resolve);
      set({ confirmReq: { ...opts, id } });
    });
  },

  resolveConfirm: (ok) => {
    const req = get().confirmReq;
    if (!req) return;
    const fn = confirmResolvers.get(req.id);
    confirmResolvers.delete(req.id);
    set({ confirmReq: null });
    if (fn) fn(ok);
  },

  addLog: (level, scope, message) => {
    set((s) => ({
      logs: [{ id: uid('log'), at: nowISO(), level, scope, message }, ...s.logs].slice(0, MAX_LOGS),
    }));
  },

  clearLogs: () => set({ logs: [] }),

  createProjectFromDraft: (input) => {
    const state = get();
    const templateKey = ensureTemplateKey(input.templateKey);
    const tpl = getTemplate(templateKey);
    const now = nowISO();
    const planAssetId = input.planAssetId || uid('asset_plan');
    const venue = buildVenueFromTemplate(tpl, input.boundary, planAssetId, input.imageWidthPx, input.imageHeightPx);
    venue.calibration = input.calibration;
    const priceTable =
      state.priceTables.find((t) => t.id === (state.projects[0]?.priceTableId ?? '')) ??
      defaultPriceTableOf(state) ??
      createSeedPriceTable();
    const project: Project = {
      id: uid('proj'),
      code: newProjectCode(state.projects.length),
      name: input.brief.projectName.trim() || `${input.brief.clientName.trim() || '未命名客户'} · 活动布置`,
      createdAt: now,
      updatedAt: now,
      status: 'CALIBRATED',
      version: 1,
      brief: clone({ ...input.brief, confirmed: true }),
      planAssetId,
      photoAssetIds: input.photoMetas.filter((a) => a.kind === 'photo').map((a) => a.id),
      assets: [input.planMeta, ...input.photoMetas.filter((a) => a.kind === 'photo')],
      venue,
      points: [],
      plan: null,
      bomRemarks: {},
      feeRows: clone(input.feeRows),
      discountType: 'none',
      discountValue: '',
      priceTableId: priceTable.id,
      quoteVersionMode: 'latest',
      renders: [],
      renderRegions:
        input.renderRegions && input.renderRegions.length ? input.renderRegions : RENDER_REGIONS.map((r) => r.value),
      job: null,
      exports: [],
      snapshots: [],
      templateKey,
    };
    return project;
  },

  addProject: (project) => {
    set((s) => ({
      projects: [project, ...s.projects],
      undoStacks: { ...s.undoStacks, [project.id]: [] },
      redoStacks: { ...s.redoStacks, [project.id]: [] },
    }));
  },

  updateProject: (id, updater, opts = {}) => {
    const state = get();
    const idx = state.projects.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const before = state.projects[idx];
    const draft = clone(before);
    const res = updater(draft);
    let next = res ?? draft;
    if (next.id !== id) next = { ...next, id };
    if (opts.touch !== false) next = { ...next, updatedAt: nowISO() };
    const history = opts.history !== false;
    if (history) {
      if (opts.followRig !== false) followRig(before.points, next.points);
      syncPlan(before, next);
    }
    const projects = state.projects.slice();
    projects[idx] = next;
    if (history) {
      const past = [...(state.undoStacks[id] ?? []), clone(before)].slice(-MAX_UNDO);
      set({
        projects,
        undoStacks: { ...state.undoStacks, [id]: past },
        redoStacks: { ...state.redoStacks, [id]: [] },
      });
    } else {
      set({ projects });
    }
  },

  commitProject: (id, before, next) => {
    const state = get();
    const idx = state.projects.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const committed: Project = { ...clone(next), id, updatedAt: nowISO() };
    followRig(before.points, committed.points);
    syncPlan(before, committed);
    const projects = state.projects.slice();
    projects[idx] = committed;
    const past = [...(state.undoStacks[id] ?? []), clone(before)].slice(-MAX_UNDO);
    set({
      projects,
      undoStacks: { ...state.undoStacks, [id]: past },
      redoStacks: { ...state.redoStacks, [id]: [] },
    });
  },

  undo: (id) => {
    const state = get();
    const past = state.undoStacks[id] ?? [];
    if (!past.length) return;
    const idx = state.projects.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const current = state.projects[idx];
    const prev = past[past.length - 1];
    const restored: Project = { ...clone(prev), id, updatedAt: nowISO() };
    const projects = state.projects.slice();
    projects[idx] = restored;
    set({
      projects,
      undoStacks: { ...state.undoStacks, [id]: past.slice(0, -1) },
      redoStacks: { ...state.redoStacks, [id]: [...(state.redoStacks[id] ?? []), clone(current)].slice(-MAX_UNDO) },
    });
  },

  redo: (id) => {
    const state = get();
    const future = state.redoStacks[id] ?? [];
    if (!future.length) return;
    const idx = state.projects.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const current = state.projects[idx];
    const nextOne = future[future.length - 1];
    const restored: Project = { ...clone(nextOne), id, updatedAt: nowISO() };
    const projects = state.projects.slice();
    projects[idx] = restored;
    set({
      projects,
      redoStacks: { ...state.redoStacks, [id]: future.slice(0, -1) },
      undoStacks: { ...state.undoStacks, [id]: [...(state.undoStacks[id] ?? []), clone(current)].slice(-MAX_UNDO) },
    });
  },

  clearHistory: (id) => {
    set((s) => ({
      undoStacks: { ...s.undoStacks, [id]: [] },
      redoStacks: { ...s.redoStacks, [id]: [] },
    }));
  },

  duplicateProject: (id) => {
    const state = get();
    const src = state.projects.find((p) => p.id === id);
    if (!src) return null;
    const now = nowISO();
    const copy: Project = clone(src);
    copy.id = uid('proj');
    copy.code = newProjectCode(state.projects.length);
    copy.name = `${src.name}（副本）`;
    copy.createdAt = now;
    copy.updatedAt = now;
    copy.version = 1;
    copy.exports = [];
    copy.snapshots = [];
    copy.status =
      src.status === 'GENERATING' || src.status === 'FAILED'
        ? src.points.length
          ? 'EDITING'
          : 'CALIBRATED'
        : src.status;
    if (copy.status === 'CALIBRATED' || copy.status === 'BRIEF_CONFIRMED' || copy.status === 'DRAFT') {
      // 草稿态副本仍保留已生成的点位、方案与效果图引用（资源按 assetId 共享）
      if (copy.renders.length || copy.points.length || copy.plan) copy.status = 'EDITING';
    }
    copy.snapshots = [makeSnapshot(copy, '复制自原项目', 'duplicate', now)];
    set((s) => ({
      projects: [copy, ...s.projects],
      undoStacks: { ...s.undoStacks, [copy.id]: [] },
      redoStacks: { ...s.redoStacks, [copy.id]: [] },
    }));
    get().addToast(`已创建副本「${copy.name}」`, 'success');
    get().addLog('info', 'project', `复制项目：${src.name} → ${copy.name}`);
    return copy.id;
  },

  deleteProject: (id) => {
    const state = get();
    const target = state.projects.find((p) => p.id === id);
    if (!target) return;
    const remaining = state.projects.filter((p) => p.id !== id);
    const undoStacks = { ...state.undoStacks };
    const redoStacks = { ...state.redoStacks };
    delete undoStacks[id];
    delete redoStacks[id];
    set({ projects: remaining, undoStacks, redoStacks });

    // 异步清理不再被任何项目引用的 IndexedDB 素材
    const stillUsed = new Set<string>();
    for (const p of remaining) {
      if (p.planAssetId) stillUsed.add(p.planAssetId);
      if (p.venue.planAssetId) stillUsed.add(p.venue.planAssetId);
      for (const a of p.photoAssetIds) stillUsed.add(a);
      for (const r of p.renders) stillUsed.add(r.assetId);
    }
    const candidates = new Set<string>();
    if (target.planAssetId) candidates.add(target.planAssetId);
    if (target.venue.planAssetId) candidates.add(target.venue.planAssetId);
    for (const a of target.photoAssetIds) candidates.add(a);
    for (const r of target.renders) candidates.add(r.assetId);
    for (const c of candidates) {
      if (!stillUsed.has(c)) {
        idbDeleteAsset(c).catch(() => undefined);
      }
    }
    get().addLog('info', 'project', `删除项目：${target.name}`);
  },

  generateProject: async (id, opts = {}) => {
    const state = get();
    const proj = state.projects.find((p) => p.id === id);
    if (!proj) return false;
    if (proj.status === 'GENERATING') return false;

    const tplKey = ensureTemplateKey(
      opts.templateKey ?? proj.templateKey ?? recommendTemplate(proj.brief.eventType, proj.brief.venueType)
    );
    const tpl = getTemplate(tplKey);
    const startedAt = nowISO();
    const job: JobState = { id: uid('job'), startedAt, status: 'RUNNING', stages: makeStageList() };

    set({ undoStacks: { ...get().undoStacks, [id]: [] }, redoStacks: { ...get().redoStacks, [id]: [] } });
    get().updateProject(
      id,
      (d) => {
        d.status = 'GENERATING';
        d.templateKey = tplKey;
        d.generateStartedAt = startedAt;
        d.job = clone(job);
      },
      { history: false, touch: false }
    );

    const setStage = (key: string, patch: Partial<JobStage>): void => {
      const st = job.stages.find((x) => x.key === key);
      if (!st) return;
      Object.assign(st, patch);
      get().updateProject(
        id,
        (d) => {
          d.job = clone(job);
        },
        { history: false, touch: false }
      );
    };

    let currentKey = 'parse';
    const runStage = async <T>(key: string, fn?: () => Promise<T> | T): Promise<T | undefined> => {
      currentKey = key;
      const t0 = performance.now();
      setStage(key, { status: 'RUNNING' });
      // 让浏览器有机会绘制进度，无额外展示等待。
      await delay(0);
      const res = fn ? await fn() : undefined;
      setStage(key, { status: 'DONE', durationMs: Math.max(1, Math.round(performance.now() - t0)) });
      return res;
    };

    try {
      // 1) 需求解析：确认 Brief 完整
      await runStage('parse', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        if (!fresh.brief.projectName.trim()) throw new Error('缺少项目名称');
        return true;
      });

      // 2) 空间排布：按模板 + 场地边界生成点位
      await runStage('layout', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const raw = generatePointsFromTemplate(tplKey, fresh.venue.boundary, fresh.brief);
        const pt = get().priceTables.find((t) => t.id === fresh.priceTableId) ?? defaultPriceTableOf(get());
        const items = pt && quoteContextFor(fresh, pt).version.items;
        const pts = raw.filter(
          (p) => !['light', 'lectern'].includes(p.icon) || items?.some((i) => i.enabled && i.sku === p.materialSku)
        );
        get().updateProject(
          id,
          (d) => {
            d.points = pts;
            if (d.brief.creative && pt) {
              const result = arrange(d, pt, d.brief.creative);
              d.points = result.p.points;
              d.night = result.p.night;
              d.designNotes = result.skipped;
            }
          },
          { history: false, touch: false }
        );
        return pts.length;
      });

      // 3) 几何校验：ERROR 级冲突直接失败
      await runStage('geometry', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const violations = validateLayout(fresh.points, fresh.venue);
        const errs = violations.filter((v) => v.level === 'ERROR');
        if (errs.length > 0) {
          throw new Error(`几何校验未通过：${errs[0].message}（共 ${errs.length} 项冲突），请调整场地或模板后重试`);
        }
        return violations.length;
      });

      // 4) 方案文案
      await runStage('plan', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const planDoc = composePlan(fresh.brief, fresh.points, tpl.label);
        get().updateProject(
          id,
          (d) => {
            d.plan = planDoc;
          },
          { history: false, touch: false }
        );
        return planDoc.themeTitle;
      });

      // 5) 效果示意图：预置提供方（未调用模型），强制烧录徽章 + 元数据自检
      await runStage('render', async () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const regions: RenderRegion[] = fresh.renderRegions.length
          ? fresh.renderRegions
          : RENDER_REGIONS.map((r) => r.value);
        const existing = opts.regenerateRenders === false ? fresh.renders : [];
        const out: RenderItem[] = [];
        for (const region of regions) {
          const keep = existing.find((r) => r.region === region && r.provider === 'preset');
          if (keep) {
            out.push(keep);
            continue;
          }
          const t0 = performance.now();
          const svg = generateRenderSvg(fresh.brief, region);
          const raw = await rasterizeSvgToPng(svg, 1600, 900);
          const png = stampAigcMeta(raw, 'preset');
          const chk = await selfCheckRenderPng(png);
          if (!chk.pass) {
            throw new Error(`效果图标识自检未通过（${regionLabelOf(region)}），已丢弃：${chk.note}`);
          }
          const assetId = uid('asset_rn');
          await idbPutAsset(assetId, png);
          out.push({
            id: uid('rn'),
            region,
            regionLabel: regionLabelOf(region),
            assetId,
            provider: 'preset',
            aigc: true,
            watermarked: true,
            caption: RENDER_CAPTION,
            promptDigest: buildPromptDigest(fresh.brief, region),
            createdAt: nowISO(),
            durationMs: Math.max(1, Math.round(performance.now() - t0)),
          });
        }
        get().updateProject(
          id,
          (d) => {
            d.renders = out;
            d.renderRegions = regions;
          },
          { history: false, touch: false }
        );
        return out.length;
      });

      // 6) 物料清单
      await runStage('bom', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const priceTable = get().priceTables.find((t) => t.id === fresh.priceTableId) ?? defaultPriceTableOf(get());
        if (!priceTable) throw new Error('未找到可用价格表');
        const ctx = quoteContextFor(fresh, priceTable);
        if (ctx.bom.length === 0) throw new Error('物料清单为空，请检查点位与价格表 SKU');
        for (const row of ctx.bom) {
          if (!ctx.version.items.some((it) => it.sku === row.sku)) {
            throw new Error(`物料「${row.name}」引用的 SKU ${row.sku} 未在价格表中找到`);
          }
        }
        return ctx.bom.length;
      });

      // 7) 报价计算
      let quoteTotal = '';
      await runStage('quote', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const priceTable = get().priceTables.find((t) => t.id === fresh.priceTableId) ?? defaultPriceTableOf(get());
        if (!priceTable) throw new Error('未找到可用价格表');
        const quote = computeQuote(fresh, priceTable);
        if (quote.error) throw new Error(`报价计算失败：${quote.error}`);
        quoteTotal = quote.summary.total;
        return quote.summary.total;
      });

      // 8) 对账校验
      await runStage('reconcile', () => {
        const fresh = get().projects.find((p) => p.id === id);
        if (!fresh) throw new Error('项目不存在或已被删除');
        const priceTable = get().priceTables.find((t) => t.id === fresh.priceTableId) ?? defaultPriceTableOf(get());
        if (!priceTable) throw new Error('未找到可用价格表');
        const quote = computeQuote(fresh, priceTable);
        if (quote.reconcile.status !== 'PASS') {
          const first = quote.reconcile.diffs[0];
          throw new Error(`对账校验未通过：${first ? first.message : '存在差异'}`);
        }
        return quoteTotal;
      });

      job.status = 'DONE';
      job.endedAt = nowISO();
      const endedAt = job.endedAt;
      get().updateProject(
        id,
        (d) => {
          d.job = clone(job);
          d.status = 'EDITING';
          d.generatedAt = endedAt;
          const snap = makeSnapshot(d, '生成完成快照', 'generate', endedAt);
          d.snapshots = [snap, ...d.snapshots].slice(0, MAX_SNAPSHOTS);
          d.updatedAt = endedAt;
        },
        { history: false, touch: false }
      );
      set({
        undoStacks: { ...get().undoStacks, [id]: [] },
        redoStacks: { ...get().redoStacks, [id]: [] },
      });
      get().addToast('方案生成完成，可继续对话改稿或导出', 'success');
      get().addLog('info', 'generate', `项目「${proj.name}」生成完成（模板：${tpl.label}）`);
      return true;
    } catch (e) {
      const msg = errMsg(e);
      job.status = 'FAILED';
      job.endedAt = nowISO();
      const failedStage = job.stages.find((s) => s.key === currentKey);
      if (failedStage) {
        failedStage.status = 'FAILED';
        failedStage.error = msg;
      }
      get().updateProject(
        id,
        (d) => {
          d.status = 'FAILED';
          d.job = clone(job);
        },
        { history: false, touch: false }
      );
      get().addToast(`生成失败：${msg}`, 'error');
      get().addLog('error', 'generate', `项目「${proj.name}」生成失败：${msg}`);
      return false;
    }
  },

  generateRender: async (id, region) => {
    const proj = get().projects.find((p) => p.id === id);
    if (!proj) return null;
    const t0 = performance.now();
    const svg = generateRenderSvg(proj.brief, region);
    const raw = await rasterizeSvgToPng(svg, 1600, 900);
    const png = stampAigcMeta(raw, 'preset');
    const chk = await selfCheckRenderPng(png);
    if (!chk.pass) {
      // 自检失败：丢弃，不写入素材库、不关联项目
      throw new Error(`效果图标识自检未通过，已丢弃：${chk.note}`);
    }
    const assetId = uid('asset_rn');
    await idbPutAsset(assetId, png);
    const item: RenderItem = {
      id: uid('rn'),
      region,
      regionLabel: regionLabelOf(region),
      assetId,
      provider: 'preset',
      aigc: true,
      watermarked: true,
      caption: RENDER_CAPTION,
      promptDigest: buildPromptDigest(proj.brief, region),
      createdAt: nowISO(),
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
    };
    const order = { stage: 0, entrance: 1, group: 2 } as const;
    get().updateProject(id, (d) => {
      const idx = d.renders.findIndex((r) => r.region === region);
      if (idx >= 0) d.renders[idx] = item;
      else d.renders.push(item);
      d.renders.sort((a, b) => order[a.region] - order[b.region]);
      if (!d.renderRegions.includes(region)) d.renderRegions = [...d.renderRegions, region];
    });
    get().addLog('info', 'render', `重新生成效果示意图：${regionLabelOf(region)}（预置示意）`);
    return item;
  },

  applyDialogCommand: (id, raw) => {
    const state = get();
    const proj = state.projects.find((p) => p.id === id);
    if (!proj) return { ok: false, summary: '项目不存在', error: '项目不存在' };
    const priceTable = state.priceTables.find((t) => t.id === proj.priceTableId) ?? defaultPriceTableOf(state);
    if (!priceTable) return { ok: false, summary: '未找到可用价格表', error: '未找到可用价格表' };
    const version = quoteContextFor(proj, priceTable).version;
    let parsed;
    try {
      parsed = parseCommand(raw, proj, version);
    } catch (e) {
      return { ok: false, summary: errMsg(e), error: errMsg(e) };
    }
    if (!parsed.ok || !parsed.action) {
      return { ok: false, summary: parsed.summary, error: parsed.error ?? parsed.summary };
    }
    try {
      const action = parsed.action;
      let changes: string[] = [];
      get().updateProject(id, (d) => {
        const applied = applyCommand(d, action, version);
        changes = applied.changes;
        return applied.project;
      });
      get().addLog('info', 'command', `对话改稿：${raw} → ${parsed.summary}`);
      return {
        ok: true,
        summary: parsed.summary,
        changes,
        showScene: ['scene', 'appearance', 'add'].includes(action.type),
      };
    } catch (e) {
      return { ok: false, summary: errMsg(e), error: errMsg(e) };
    }
  },

  commitExport: (id, nextProject) => {
    get().updateProject(
      id,
      () => ({ ...clone(nextProject), exports: clone(nextProject.exports).slice(0, MAX_EXPORTS) }),
      {
        history: false,
        touch: false,
      }
    );
    set({
      undoStacks: { ...get().undoStacks, [id]: [] },
      redoStacks: { ...get().redoStacks, [id]: [] },
    });
  },

  savePriceTable: (id, input) => {
    const state = get();
    const pt = state.priceTables.find((t) => t.id === id);
    if (!pt) return 0;
    const cur = currentVersionOf(pt);
    if (!cur) return 0;
    const now = nowISO();
    const items: PriceItem[] = cloneItems(
      input.items.map((it) => {
        let price = it.unitPriceExclTax;
        try {
          price = toMoneyStr(it.unitPriceExclTax);
        } catch {
          price = it.unitPriceExclTax;
        }
        return { ...it, unitPriceExclTax: price, ext: { ...(it.ext ?? {}) } };
      })
    );
    const nextVersion = pt.currentVersion + 1;
    const version = {
      version: nextVersion,
      taxRate: input.taxRate,
      defaultDiscount: cur.defaultDiscount,
      items,
      createdAt: now,
      note: input.note?.trim() ?? '',
      changeSummary: input.changeSummary?.trim() || '调整价格表并生成新版本',
    };
    const updated: PriceTable = {
      ...pt,
      name: input.name?.trim() || pt.name,
      currentVersion: nextVersion,
      versions: [...pt.versions, version],
      updatedAt: now,
    };
    // 使用该价格表的项目：保存一份升级前快照，保护既有报价可回溯
    const projects = state.projects.map((p) => {
      if (p.priceTableId !== id) return p;
      const snap = makeSnapshot(p, `价格表升至 V${nextVersion} 前快照`, 'price_table', now);
      return { ...p, snapshots: [snap, ...p.snapshots].slice(0, MAX_SNAPSHOTS) };
    });
    set({ priceTables: state.priceTables.map((t) => (t.id === id ? updated : t)), projects });
    persistNow();
    get().addToast(`价格表已保存为 V${nextVersion}，历史版本与快照已保留`, 'success');
    get().addLog('info', 'price', `价格表「${updated.name}」保存为 V${nextVersion}（税率 ${version.taxRate}）`);
    return nextVersion;
  },

  updateSettings: (patch) => {
    set((s) => ({
      settings: {
        llm: { ...s.settings.llm, ...(patch.llm ?? {}) },
        image: { ...s.settings.image, ...(patch.image ?? {}) },
        clientNameDefault: patch.clientNameDefault ?? s.settings.clientNameDefault,
      },
    }));
  },

  reseedDemo: async () => {
    const bundle = await buildDemoSeed();
    set({
      priceTables: [bundle.priceTable],
      projects: bundle.projects,
      undoStacks: {},
      redoStacks: {},
      logs: [
        {
          id: uid('log'),
          at: nowISO(),
          level: 'info',
          scope: 'seed',
          message: '已重置演示数据：恢复预置价格表与 2 个演示项目',
        },
      ],
    });
    persistNow();
    get().addToast('演示数据已重置', 'success');
  },
}));

// 订阅状态变化并节流持久化（仅持久化 projects / priceTables / settings / logs）
useAppStore.subscribe((state) => {
  schedulePersist(state);
});
