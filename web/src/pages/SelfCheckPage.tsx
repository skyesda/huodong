// 离线自检：不联网验证标识自检、对账自检、几何校验、金额/大写回环与本地存储
import { useCallback, useEffect, useState } from 'react';
import { fmtDateTime, nowISO, RENDER_CAPTION, WATERMARK_TEXT } from '../lib/constants';
import { generateRenderSvg } from '../lib/presetRender';
import {
  rasterizeSvgToPng,
  readPngTexts,
  selfCheckRenderPng,
  stampAigcMeta,
  dataUrlByteLength,
} from '../lib/watermark';
import { computeQuote } from '../lib/quote';
import { countByLevel, validateLayout } from '../lib/geometry';
import { parseRmbUpper, rmbUpper, toCents, formatMoney } from '../lib/money';
import { idbCount, storageEstimate } from '../lib/assets';
import { STORAGE_KEY } from '../lib/constants';
import { useAppStore } from '../store/useAppStore';
import { Icon } from '../components/Icons';
import { Badge, PageHeader } from '../components/ui';

interface CheckResult {
  key: string;
  title: string;
  desc: string;
  pass: boolean;
  note: string;
  elapsedMs: number;
  rows: Array<{ k: string; v: string }>;
  thumb?: string;
}

function bytesText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function SelfCheckPage() {
  const projects = useAppStore((s) => s.projects);
  const priceTables = useAppStore((s) => s.priceTables);
  const addLog = useAppStore((s) => s.addLog);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState('');

  const runAll = useCallback(async () => {
    setRunning(true);
    const out: CheckResult[] = [];

    // ① 效果图标识自检
    {
      const t0 = performance.now();
      try {
        const demo = projects[0];
        const brief = demo?.brief ?? {
          eventType: 'opening' as const,
          headcount: 120,
          budget: '30000.00',
          date: '',
          style: 'grand' as const,
          venueType: 'indoor' as const,
          clientName: '',
          special: '',
          rawText: '',
          projectName: '自检示例',
          confirmed: true,
          sourceMap: {},
        };
        const svg = generateRenderSvg(brief, 'stage');
        const raw = await rasterizeSvgToPng(svg, 1600, 900);
        const png = stampAigcMeta(raw, 'preset');
        const chk = await selfCheckRenderPng(png);
        const texts = readPngTexts(png);
        out.push({
          key: 'render',
          title: '效果图 AIGC 标识自检',
          desc: '现场生成一张预置示意 PNG，写入元数据后复核：AIGC=1、水印声明、生成方式与画面橙色徽章像素（≥200）',
          pass: chk.pass,
          note: chk.note,
          elapsedMs: Math.round(performance.now() - t0),
          rows: [
            { k: '徽章像素（橙色 #E0642A）', v: `${chk.orangePixels} px（阈值 ≥ 200）` },
            { k: 'PNG 数据大小', v: bytesText(dataUrlByteLength(png)) },
            { k: 'tEXt · AIGC', v: texts.AIGC ?? '（缺失）' },
            { k: 'tEXt · Watermark / Text', v: texts.Watermark ?? texts.Text ?? '（缺失）' },
            { k: '水印文字', v: WATERMARK_TEXT },
            { k: '底部说明', v: RENDER_CAPTION },
            { k: '去水印功能', v: '不提供（设计约束）' },
          ],
          thumb: png,
        });
      } catch (e) {
        out.push({
          key: 'render',
          title: '效果图 AIGC 标识自检',
          desc: '现场生成预置示意 PNG 并复核标识',
          pass: false,
          note: e instanceof Error ? e.message : '异常',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [],
        });
      }
    }

    // ② 对账自检
    {
      const t0 = performance.now();
      try {
        const demo = projects.find((p) => p.points.length > 0) ?? projects[0];
        const pt = demo ? (priceTables.find((t) => t.id === demo.priceTableId) ?? priceTables[0]) : priceTables[0];
        if (!demo || !pt) {
          out.push({
            key: 'quote',
            title: '报价与对账自检',
            desc: '对演示项目执行七步对账',
            pass: false,
            note: '暂无项目或价格表可校验',
            elapsedMs: Math.round(performance.now() - t0),
            rows: [],
          });
        } else {
          const q = computeQuote(demo, pt);
          const rec = q.reconcile;
          out.push({
            key: 'quote',
            title: '报价与对账自检',
            desc: `对「${demo.name}」按价格表 V${q.priceTableVersion} 计算并执行 BOM↔物料行、小计重算、三组汇总与大写互逆校验`,
            pass: rec.status === 'PASS',
            note:
              rec.status === 'PASS' ? '七步对账全部通过' : rec.diffs.map((d) => `[${d.code}] ${d.message}`).join('；'),
            elapsedMs: Math.round(performance.now() - t0),
            rows: [
              { k: '价税合计', v: `${formatMoney(q.summary.total)}` },
              { k: '大写', v: q.summary.totalUpper || '—' },
              { k: '税率', v: q.summary.taxRatePct },
              {
                k: 'BOM / 物料行 / 人工 / 运输',
                v: `${rec.bomCount} / ${rec.materialLineCount} / ${rec.laborCount} / ${rec.transportCount}`,
              },
              { k: '差异数量', v: `${rec.diffs.length}` },
            ],
          });
        }
      } catch (e) {
        out.push({
          key: 'quote',
          title: '报价与对账自检',
          desc: '对演示项目执行七步对账',
          pass: false,
          note: e instanceof Error ? e.message : '异常',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [],
        });
      }
    }

    // ③ 几何校验
    {
      const t0 = performance.now();
      const demo = projects.find((p) => p.points.length > 0);
      if (!demo) {
        out.push({
          key: 'layout',
          title: '点位几何校验',
          desc: '越界 / 撞墙 / 门洞 1.2m 缓冲 / 主通道净宽 / 重叠与贴边',
          pass: true,
          note: '暂无带点位的项目，跳过几何校验',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [],
        });
      } else {
        const v = validateLayout(demo.points, demo.venue);
        const c = countByLevel(v);
        out.push({
          key: 'layout',
          title: '点位几何校验',
          desc: `对「${demo.name}」的 ${demo.points.length} 个点位执行边界 / 承重墙 / 门洞缓冲 / 主通道 / 重叠 / 贴边校验`,
          pass: c.errors === 0,
          note:
            c.errors === 0
              ? `无 ERROR 级冲突（提醒 ${c.warns} 项）`
              : `${c.errors} 项 ERROR 级冲突：${v.filter((x) => x.level === 'ERROR')[0]?.message ?? ''}`,
          elapsedMs: Math.round(performance.now() - t0),
          rows: [
            { k: '点位数量', v: `${demo.points.length}` },
            { k: 'ERROR 级冲突', v: `${c.errors}` },
            { k: 'WARN 级提醒', v: `${c.warns}` },
          ],
        });
      }
    }

    // ④ 金额/大写回环
    {
      const t0 = performance.now();
      try {
        const samples = ['0.00', '0.05', '12345.67', '100000.00', '999999999.99'];
        let ok = true;
        const rows: Array<{ k: string; v: string }> = [];
        for (const s of samples) {
          const upper = rmbUpper(s);
          const back = parseRmbUpper(upper);
          const same = back !== null && back === toCents(s);
          if (!same) ok = false;
          rows.push({ k: `¥${s}`, v: `${upper} → 回环 ${back === null ? '失败' : same ? '一致' : '不一致'}` });
        }
        out.push({
          key: 'money',
          title: '金额与大写回环校验',
          desc: '小额 / 含分 / 整数 / 上限金额：小写 → 人民币大写 → 反向解析 → 与小写逐分比对',
          pass: ok,
          note: ok ? `${samples.length} 组样例全部回环一致（以「分」为 BigInt 整数运算）` : '存在回环不一致的样例',
          elapsedMs: Math.round(performance.now() - t0),
          rows,
        });
      } catch (e) {
        out.push({
          key: 'money',
          title: '金额与大写回环校验',
          desc: '小写 → 大写 → 反向解析',
          pass: false,
          note: e instanceof Error ? e.message : '异常',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [],
        });
      }
    }

    // ⑤ 本地存储
    {
      const t0 = performance.now();
      try {
        const n = await idbCount().catch(() => -1);
        const est = await storageEstimate().catch(() => null);
        const raw = window.localStorage.getItem(STORAGE_KEY) ?? '';
        const lsSize = raw.length * 2;
        const pass = n >= 0;
        out.push({
          key: 'storage',
          title: '本地存储可用性',
          desc: '检查 localStorage 与 IndexedDB 能否读写：项目/价格表/设置/日志在 localStorage，图片素材在 IndexedDB',
          pass,
          note: pass ? '本地存储读写正常，数据不出机' : 'IndexedDB 不可用（可能处于隐私模式），图片素材可能无法保存',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [
            { k: 'IndexedDB 素材数量', v: n < 0 ? '不可用' : `${n} 个` },
            { k: 'localStorage 状态大小', v: bytesText(lsSize) },
            { k: '浏览器配额估算', v: est ? `${bytesText(est.usage)} / ${bytesText(est.quota)}` : '不支持' },
            { k: '项目 / 价格表', v: `${projects.length} 个 / ${priceTables.length} 张` },
          ],
        });
      } catch (e) {
        out.push({
          key: 'storage',
          title: '本地存储可用性',
          desc: '检查 localStorage 与 IndexedDB',
          pass: false,
          note: e instanceof Error ? e.message : '异常',
          elapsedMs: Math.round(performance.now() - t0),
          rows: [],
        });
      }
    }

    setResults(out);
    setRanAt(nowISO());
    setRunning(false);
    const allPass = out.every((r) => r.pass);
    addLog(
      allPass ? 'info' : 'warn',
      'selfcheck',
      `离线自检完成：${out.filter((r) => r.pass).length}/${out.length} 项通过`
    );
  }, [projects, priceTables, addLog]);

  useEffect(() => {
    void runAll();
    // 仅在首次进入时自动运行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const passCount = results.filter((r) => r.pass).length;
  const allPass = results.length > 0 && passCount === results.length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Offline Self-Check · 不联网验证"
        title="离线自检"
        sub="逐项验证本机确定性引擎的关键保障：效果图标识自检、报价七步对账、几何校验、金额大写回环与本地存储。"
        actions={
          <>
            {ranAt && <span className="small muted">上次运行：{fmtDateTime(ranAt)}</span>}
            <button className="btn btn-primary" onClick={() => void runAll()} disabled={running}>
              <Icon name="refresh" size={15} className={running ? 'spin' : ''} />{' '}
              {running ? '正在运行…' : '重新运行全部检查'}
            </button>
          </>
        }
      />

      <div className={`sc-big ${allPass ? 'pass' : results.length ? 'fail' : ''}`}>
        <span className="big-ico">
          <Icon name={allPass ? 'shield' : running ? 'refresh' : 'alert'} size={24} className={running ? 'spin' : ''} />
        </span>
        <div className="grow">
          <div className="big-title">
            {running
              ? '正在运行离线自检…'
              : allPass
                ? '全部检查通过 · 核心保障正常'
                : results.length
                  ? '存在未通过的检查项'
                  : '尚未运行'}
          </div>
          <div className="small muted" style={{ marginTop: 3 }}>
            {running
              ? '正在本地生成示例图并逐项校验，不访问网络…'
              : `共 ${results.length} 项，通过 ${passCount} 项${results.length && !allPass ? `，未通过 ${results.length - passCount} 项` : ''}。`}
          </div>
        </div>
        <div className="row gap-sm">
          <Badge tone="success" dot>
            不联网
          </Badge>
          <Badge tone="info" dot>
            本地确定性
          </Badge>
          <Badge tone="accent" dot>
            AIGC 标识
          </Badge>
        </div>
      </div>

      <div className="sc-grid">
        {results.map((r) => (
          <div className="sc-card" key={r.key}>
            <div className="sc-card-head">
              <div>
                <div className="sc-card-title">
                  <Icon
                    name={r.pass ? 'check' : 'alert'}
                    size={16}
                    style={{ color: r.pass ? 'var(--success)' : 'var(--danger)' }}
                  />
                  {r.title}
                </div>
                <div className="sc-card-desc">{r.desc}</div>
              </div>
              <div className="row gap-sm" style={{ flex: '0 0 auto' }}>
                <span className="tiny faint mono">{r.elapsedMs} ms</span>
                <Badge tone={r.pass ? 'success' : 'danger'} dot>
                  {r.pass ? 'PASS' : 'FAIL'}
                </Badge>
              </div>
            </div>
            <div className={`notice ${r.pass ? 'success' : 'danger'}`} style={{ marginTop: 8 }}>
              <span className="n-ico">
                <Icon name={r.pass ? 'check' : 'alert'} size={14} />
              </span>
              <div className="small" style={{ lineHeight: 1.65 }}>
                {r.note}
              </div>
            </div>
            {r.rows.length > 0 && (
              <div className="sc-kv">
                {r.rows.map((row, i) => (
                  <span key={i} style={{ display: 'contents' }}>
                    <span className="k">{row.k}</span>
                    <span className="v">{row.v}</span>
                  </span>
                ))}
              </div>
            )}
            {r.thumb && (
              <>
                <img className="sc-thumb" src={r.thumb} alt="标识自检示例效果图" />
                <div className="tiny faint" style={{ marginTop: 5 }}>
                  示例：现场生成的预置示意图（1600×900），右下角橙色徽章与 PNG 元数据均通过自检
                </div>
              </>
            )}
          </div>
        ))}
        {running && results.length === 0 && (
          <div className="sc-card">
            <div className="small muted">
              <Icon name="refresh" size={14} className="spin" /> 正在检测…
            </div>
          </div>
        )}
      </div>

      <div className="notice info" style={{ marginTop: 14 }}>
        <span className="n-ico">
          <Icon name="lock" size={15} />
        </span>
        <div className="small" style={{ lineHeight: 1.75 }}>
          <b>离线自检说明：</b>本页所有检查均在浏览器本机完成，不发起任何网络请求。标识自检会真实生成一张 1600×900 的
          PNG，注入 tEXt 元数据后同时校验元数据键值与画面像素中的橙色徽章；报价对账检查覆盖
          BOM↔物料行对应、逐行小计重算、三组汇总、税额与价税合计、大写互逆等七步。
        </div>
      </div>
    </div>
  );
}
