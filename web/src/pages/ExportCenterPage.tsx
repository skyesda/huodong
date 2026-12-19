// 导出中心：合规检查清单、四文件完整导出（进度/自检/下载/版本 +1）、PDF 打印回退与导出历史
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fmtDateTime } from '../lib/constants';
import { computeQuote } from '../lib/quote';
import { formatMoney, taxRatePercent } from '../lib/money';
import { countByLevel, validateLayout } from '../lib/geometry';
import { buildBom } from '../lib/bom';
import { versionOf } from '../lib/priceSeed';
import {
  buildProposalModel,
  downloadExportFile,
  openPrintPdf,
  runFullExport,
  type ExportOutcome,
  type ExportProgressInfo,
} from '../lib/export';
import { EXPORT_TYPE_LABEL } from '../lib/export/zip';
import { renderPointMapPng, loadPlanImageElement } from '../lib/export/pointMap';
import { renderItemMeta, type ExportRenderItem } from '../lib/export/model';
import { idbGetAsset } from '../lib/assets';
import { useAppStore } from '../store/useAppStore';
import { Icon, type IconName } from '../components/Icons';
import { Badge, EmptyState, StatusBadge } from '../components/ui';
import { proposalViews } from '../scene/proposal';

function bytesText(n: number): string {
  if (n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

const EXPORT_ORDER: Array<{ key: string; icon: IconName; desc: string }> = [
  { key: 'assets', icon: 'image', desc: '按当前点位渲染效果图并检查示意标识' },
  { key: 'layout', icon: 'map', desc: '2400px 高精度点位图（标题 / 图例 / 版本水印）' },
  { key: 'pptx', icon: 'export', desc: '封面 / 需求 / 分区 / 点位图 / 效果图 / 报价 / 对账' },
  { key: 'xlsx', icon: 'quote', desc: '报价明细、物料清单和费用汇总' },
  { key: 'png', icon: 'image', desc: '带尺寸和分区的点位图' },
  { key: 'zip', icon: 'zip', desc: 'PPTX + XLSX + 点位图 + 效果图 + 离线 3D 预览 + 交付说明' },
];

export function ExportCenterPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [includeReferences, setIncludeReferences] = useState(false);
  const project = useAppStore((s) => s.projects.find((p) => p.id === id));
  const priceTables = useAppStore((s) => s.priceTables);
  const commitExport = useAppStore((s) => s.commitExport);
  const addToast = useAppStore((s) => s.addToast);
  const addLog = useAppStore((s) => s.addLog);

  const [progress, setProgress] = useState<Record<string, ExportProgressInfo>>({});
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<ExportOutcome | null>(null);
  const [versionNote, setVersionNote] = useState<string>('');
  const [printBusy, setPrintBusy] = useState(false);
  const [activeHist, setActiveHist] = useState<string>('');
  const runLock = useRef(false);

  const priceTable = project ? (priceTables.find((t) => t.id === project.priceTableId) ?? priceTables[0]) : undefined;

  const quote = useMemo(() => {
    if (!project || !priceTable) return null;
    try {
      return computeQuote(project, priceTable);
    } catch {
      return null;
    }
  }, [project, priceTable]);

  const viol = useMemo(() => (project ? validateLayout(project.points, project.venue) : []), [project]);
  const violCnt = useMemo(() => countByLevel(viol), [viol]);

  if (!project || !priceTable) {
    return (
      <div className="page">
        <EmptyState
          icon="alert"
          title="未找到项目或价格表"
          desc="项目可能已被删除，请返回项目列表重新选择。"
          action={
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              返回项目列表
            </button>
          }
        />
      </div>
    );
  }

  const p = project;
  const pt = priceTable;
  const reconcilePass = !!quote && quote.reconcile.status === 'PASS';
  const version = versionOf(pt, p.quoteVersionMode === 'history' ? p.quoteVersion : undefined);
  const bom = buildBom(p.points, version, p.bomRemarks);
  const renderOk = p.renders.length > 0;
  const canExport = reconcilePass && !running && !printBusy;

  const checklist = [
    {
      state: p.points.length > 0 ? 'pass' : 'fail',
      title: `点位与几何校验：${p.points.length} 个点位`,
      sub:
        p.points.length === 0
          ? '尚未生成点位，请返回工作台重新生成'
          : violCnt.errors > 0
            ? `有 ${violCnt.errors} 处冲突，请先回工作台检查位置`
            : violCnt.warns > 0
              ? `有 ${violCnt.warns} 项重叠或贴边提醒`
              : '边界 / 承重墙 / 门洞 / 主通道均通过',
      warnOnly: p.points.length > 0 && violCnt.errors === 0 && violCnt.warns > 0,
    },
    {
      state: 'pass',
      title: '效果图与现场照片',
      sub: p.venue.photoFit?.share ? '现场照片将纳入方案书和交付包。' : '按当前布置生成示意图，不附现场照片。',
    },
    {
      state: bom.length > 0 ? 'pass' : 'fail',
      title: `物料清单：${bom.length} 行`,
      sub: '按点位统计尺寸、材质与数量',
    },
    {
      state: reconcilePass ? 'pass' : 'fail',
      title: `报价与对账：${reconcilePass ? '通过' : '未通过'}`,
      sub: reconcilePass
        ? `物料 ${quote?.reconcile.materialLineCount} 项，人工 ${quote?.reconcile.laborCount} 项，运输 ${quote?.reconcile.transportCount} 项`
        : quote?.reconcile.diffs.map((d) => `[${d.code}] ${d.message}`).join('；') || '报价计算异常',
    },
  ];

  const startExport = async () => {
    if (runLock.current) return;
    if (!reconcilePass) {
      addToast('报价对账未通过，无法导出，请返回工作台修复差异', 'error');
      return;
    }
    if (p.status === 'GENERATING') {
      addToast('方案正在生成中，请稍候再导出', 'warn');
      return;
    }
    runLock.current = true;
    setRunning(true);
    setOutcome(null);
    setVersionNote('');
    setProgress({});
    try {
      const res = await runFullExport(p, pt, {
        includeReferences,
        onProgress: (info) => setProgress((prev) => ({ ...prev, [info.key]: info })),
      });
      setOutcome(res);
      if (res.ok && res.nextProject) {
        commitExport(p.id, res.nextProject);
        setVersionNote(`本次导出为 v${p.version}，已保存快照。`);
        addToast('文件已就绪，可下载交付包。', 'success');
        addLog('info', 'export', `完整导出完成：${p.name} v${p.version} → v${p.version + 1}`);
      } else {
        const msg = res.error ?? '导出失败';
        addToast(msg, 'error');
        addLog('error', 'export', `导出失败：${p.name}：${msg}`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '导出异常';
      setOutcome({ ok: false, files: [], error: msg });
      addToast(`导出异常：${msg}`, 'error');
    } finally {
      setRunning(false);
      runLock.current = false;
    }
  };

  const openPdfPrint = async () => {
    if (printBusy) return;
    setPrintBusy(true);
    try {
      const renders = p.renders
        .slice()
        .sort(
          (a, b) =>
            (({ stage: 0, entrance: 1, group: 2 })[a.region] ?? 9) -
            ({ stage: 0, entrance: 1, group: 2 }[b.region] ?? 9)
        );
      const renderItems: ExportRenderItem[] = [];
      renderItems.push(...(await proposalViews(p)));
      for (const r of includeReferences || !renderItems.length ? renders : []) {
        const png = await idbGetAsset(r.assetId);
        if (!png) {
          addToast(`效果图素材缺失（${r.regionLabel}），无法打开打印视图`, 'error');
          setPrintBusy(false);
          return;
        }
        renderItems.push(renderItemMeta(r, png));
      }
      const planImg = await idbGetAsset(p.venue.planAssetId).catch(() => null);
      const planImgEl = await loadPlanImageElement(planImg);
      const lp = await renderPointMapPng(p, {
        width: 2400,
        planImage: planImgEl,
        showTitle: true,
        showLegend: true,
        versionLabel: `v${p.version} · 打印视图`,
      });
      const model = buildProposalModel(p, pt, renderItems, lp.dataUrl, new Date());
      const res = openPrintPdf(model);
      addToast(res.message, res.ok ? 'info' : 'error');
      addLog('info', 'export', `打开 PDF 打印视图（${res.mode}）：${res.message}`);
    } catch (e) {
      addToast(e instanceof Error ? e.message : '打开打印视图失败', 'error');
    } finally {
      setPrintBusy(false);
    }
  };

  const downloadFile = (fileName: string, fallbackBlobUrl?: string) => {
    const ok = downloadExportFile(fileName, fallbackBlobUrl);
    if (!ok) {
      addToast('这份文件已过期，请重新导出。', 'warn');
    } else {
      addToast(`已开始下载：${fileName}`, 'success');
    }
  };

  return (
    <div className="page">
      <div className="wb-top">
        <div className="grow" style={{ minWidth: 260 }}>
          <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/projects/${p.id}`)}>
              <Icon name="chevronLeft" size={14} /> 返回工作台
            </button>
            <span className="mono small muted">{p.code}</span>
            <StatusBadge status={p.status} />
            <Badge tone="ink">v{p.version}</Badge>
            <Badge tone="neutral">价格表 V{quote?.priceTableVersion ?? pt.currentVersion}</Badge>
            <Badge tone="info">税率 {taxRatePercent(quote?.taxRate ?? version?.taxRate ?? '0.0000')}</Badge>
          </div>
          <h1 className="wb-title">导出中心 · {p.name}</h1>
          <div className="wb-meta">
            <span>价税合计 {formatMoney(quote?.summary.total ?? '0.00')}</span>
            <span>·</span>
            <span>点位 {p.points.length}</span>
            <span>·</span>
            <span>物料 {bom.length} 项</span>
            <span>· ZIP 含离线 3D 交互示意</span>
          </div>
        </div>
        <div className="wb-actions">
          <button
            className="btn btn-outline btn-sm"
            onClick={openPdfPrint}
            disabled={printBusy || running || !reconcilePass}
          >
            <Icon name="printer" size={14} className={printBusy ? 'spin' : ''} />{' '}
            {printBusy ? '准备打印…' : '打印 / 另存 PDF'}
          </button>
          <button className="btn btn-accent" onClick={startExport} disabled={!canExport}>
            <Icon name="export" size={15} className={running ? 'spin' : ''} /> {running ? '正在导出…' : '开始完整导出'}
          </button>
        </div>
      </div>

      <div className="exp-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {outcome && (
            <div className={`exp-result ${outcome.ok ? 'ok' : 'fail'}`}>
              <div className="er-title">
                <Icon name={outcome.ok ? 'check' : 'alert'} size={19} />
                {outcome.ok ? '导出完成 · 全部文件通过自检' : '导出未完成'}
              </div>
              <div className="er-desc">{outcome.ok ? versionNote : outcome.error}</div>
              {outcome.files.length > 0 && (
                <div className="exp-file-list">
                  {outcome.files.map((f) => (
                    <div className="exp-file" key={f.fileName + f.type}>
                      <span className="ef-ico">
                        <Icon
                          name={
                            f.type === 'pptx'
                              ? 'export'
                              : f.type === 'xlsx'
                                ? 'quote'
                                : f.type === 'png'
                                  ? 'image'
                                  : 'zip'
                          }
                          size={17}
                        />
                      </span>
                      <div className="ef-main">
                        <div className="ef-name" title={f.fileName}>
                          {f.fileName}
                        </div>
                        <div className="ef-meta">
                          <span>{EXPORT_TYPE_LABEL[f.type]}</span>
                          <span>{bytesText(f.sizeBytes)}</span>
                          <span className={f.selfCheckPASS ? 't-success' : 't-danger'}>
                            {f.selfCheckPASS ? '已核对' : f.selfCheckNote}
                          </span>
                        </div>
                      </div>
                      <button
                        className="btn btn-outline btn-sm"
                        disabled={!f.selfCheckPASS}
                        onClick={() => downloadFile(f.fileName, f.blobUrl)}
                      >
                        <Icon name="save" size={13} /> 下载
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {outcome.renderSelfChecks && outcome.renderSelfChecks.length > 0 && (
                <div className="small muted" style={{ marginTop: 10, lineHeight: 1.8 }}>
                  效果图标识复核：
                  {outcome.renderSelfChecks.map((c) => `${c.regionLabel} ${c.pass ? '✓' : '✗'}`).join(' · ')}
                </div>
              )}
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">导出内容</div>
                <div className="card-sub">交付包包含方案书、报价单、点位图、效果图和 3D 离线预览。</div>
              </div>
              <Badge tone={reconcilePass ? 'success' : 'danger'} dot>
                {reconcilePass ? '可导出' : '已阻止'}
              </Badge>
            </div>
            <div className="card-body">
              <div className="exp-steps">
                {EXPORT_ORDER.map((st, i) => {
                  const pg = progress[st.key];
                  const status = pg?.status ?? 'idle';
                  return (
                    <div key={st.key} className={`exp-step ${status}`}>
                      <span className="es-ico">
                        {status === 'done' ? (
                          <Icon name="check" size={14} strokeWidth={2.4} />
                        ) : status === 'running' ? (
                          <Icon name="refresh" size={14} className="spin" />
                        ) : status === 'failed' ? (
                          <Icon name="x" size={14} strokeWidth={2.4} />
                        ) : (
                          String(i + 1).padStart(2, '0')
                        )}
                      </span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="es-name">{pg?.label ?? EXPORT_PLACEHOLDER[st.key]}</div>
                        <div className="es-detail">{status === 'failed' ? pg?.detail : st.desc}</div>
                      </div>
                      {status === 'done' && <span className="badge t-success">完成</span>}
                      {status === 'failed' && <span className="badge t-danger">失败</span>}
                      {status === 'running' && <span className="badge t-info">进行中</span>}
                    </div>
                  );
                })}
              </div>
              {renderOk && (
                <label className="row gap-sm small" style={{ marginTop: 14 }}>
                  <input
                    type="checkbox"
                    disabled={running || printBusy}
                    checked={includeReferences}
                    onChange={(e) => setIncludeReferences(e.target.checked)}
                  />
                  另附 {p.renders.length} 张风格参考图（仅供选色与造型参考）
                </label>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">导出历史（{p.exports.length}）</div>
                <div className="card-sub">刷新页面后保留记录，文件需重新导出。</div>
              </div>
            </div>
            <div className="card-body">
              {p.exports.length === 0 ? (
                <div className="small muted">暂无导出记录。</div>
              ) : (
                <div className="exp-hist">
                  {p.exports.map((rec) => {
                    const open = activeHist === rec.id || (activeHist === '' && rec.id === p.exports[0]?.id);
                    return (
                      <div className="exp-hist-item" key={rec.id}>
                        <button
                          className="exp-hist-head"
                          style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                          onClick={() => setActiveHist(open ? '__none__' : rec.id)}
                        >
                          <Badge tone="ink">v{rec.version}</Badge>
                          <Badge tone={rec.allPass ? 'success' : 'danger'} dot>
                            {rec.allPass ? '全部自检通过' : '存在失败文件'}
                          </Badge>
                          <span className="mono small muted">价格表 V{rec.priceTableVersion}</span>
                          <span className="small muted">{fmtDateTime(rec.createdAt)}</span>
                          <span className="grow" />
                          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={15} />
                        </button>
                        {open && (
                          <div className="exp-hist-body">
                            {rec.files.map((f, idx) => (
                              <div className="exp-hist-row" key={f.fileName + idx}>
                                <Icon
                                  name={
                                    f.type === 'pptx'
                                      ? 'export'
                                      : f.type === 'xlsx'
                                        ? 'quote'
                                        : f.type === 'png'
                                          ? 'image'
                                          : 'zip'
                                  }
                                  size={14}
                                />
                                <span className="fn" title={f.fileName}>
                                  {f.fileName}
                                </span>
                                <span className="mono tiny muted">{bytesText(f.sizeBytes)}</span>
                                <Badge tone={f.selfCheckPASS ? 'success' : 'danger'}>
                                  {f.selfCheckPASS ? '已核对' : '需检查'}
                                </Badge>
                                <button
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => downloadFile(f.fileName, f.blobUrl)}
                                >
                                  <Icon name="save" size={13} /> 下载
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="side-stack">
          <div className="card">
            <div className="card-head">
              <div className="card-title">交付前检查</div>
              <Badge tone={canExport ? 'success' : 'danger'} dot>
                {canExport ? '全部就绪' : reconcilePass ? '导出中…' : '有阻止项'}
              </Badge>
            </div>
            <div className="card-body">
              <div className="checklist">
                {checklist.map((c, i) => (
                  <div className={`ck ${c.warnOnly ? 'warn' : c.state}`} key={i}>
                    <span className="ck-ico">
                      <Icon
                        name={c.state === 'pass' ? 'check' : c.state === 'warn' ? 'info' : 'x'}
                        size={12}
                        strokeWidth={2.4}
                      />
                    </span>
                    <div>
                      <div>{c.title}</div>
                      <div className="ck-sub">{c.sub}</div>
                    </div>
                  </div>
                ))}
              </div>
              {!reconcilePass && (
                <button
                  className="btn btn-primary btn-block"
                  style={{ marginTop: 12 }}
                  onClick={() => navigate(`/projects/${p.id}?tab=quote`)}
                >
                  <Icon name="chevronLeft" size={14} /> 返回工作台修复对账差异
                </button>
              )}
            </div>
          </div>

          <div className="notice info">
            <Icon name="shield" size={16} />
            <div>所有效果图均标注“示意”。只想展示布局时，可在 3D 布置中单独导出不含报价的预览文件。</div>
          </div>
        </div>
      </div>
    </div>
  );
}

const EXPORT_PLACEHOLDER: Record<string, string> = {
  assets: '准备素材与底图',
  layout: '绘制高精度点位图',
  pptx: '生成方案书 PPTX',
  xlsx: '生成报价单 XLSX',
  png: '导出点位图 PNG',
  zip: '打包交付包 ZIP',
};
