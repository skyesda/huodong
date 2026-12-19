import { useEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { Project, PriceTable } from '../types';
import { Modal } from './ui';
import { Icon } from './Icons';
import { useAppStore } from '../store/useAppStore';
import { askDesigner, normalizedDesign, jpeg, limitExtras } from '../lib/creative';
import { arrange, reviewProject, seatCount } from '../lib/arrange';
import { computeQuote, quoteContextFor } from '../lib/quote';
import { formatMoney, toCents, centsToStr } from '../lib/money';
import { validateLayout, polygonBounds } from '../lib/geometry';
import { proposalViews } from '../scene/proposal';
import { downloadBlob } from '../lib/watermark';
import type { ExportRenderItem } from '../lib/export/model';
import { elevation } from '../lib/footprint';

const examples = [
  '从观众视角检查遮挡，优化主视觉、灯光和动线，做成可给客户看的提案。',
  '保留舞台和座位，精简次要装饰并核对预算。',
  '把舞台和入口换成蓝白科技风，调整灯光，保留现有活动名。',
];
const err = (e: unknown) => (e instanceof Error ? e.message : '处理失败，请重试');
function context(p: Project, pt: PriceTable, prompt: string) {
  const b = polygonBounds(p.venue.boundary);
  const items = quoteContextFor(p, pt).version.items.filter((i) => i.enabled && i.category === 'material');
  const content = {
    修改目标: prompt,
    活动: p.brief.eventType,
    空间: p.brief.venueType,
    当前标题: p.plan?.themeTitle,
    当前风格: p.brief.style,
    原主色: p.brief.creative?.color,
    原灯色: p.brief.creative?.lightColor,
    夜场: !!p.night,
    预计人数: p.brief.headcount,
    场地米: [b.maxX - b.minX, b.maxY - b.minY],
    门洞: p.venue.doors.slice(0, 10),
    通道: p.venue.aisles.slice(0, 8),
    墙柱: p.venue.walls.slice(0, 20),
    净高: p.venue.room?.height,
    点位字段: '序号 名称 编码 中心X 中心Y 离地 宽 深 高 数量 旋转角',
    点位: p.points
      .slice(0, 110)
      .map((q, i) => [
        i + 1,
        q.name.slice(0, 24),
        q.materialSku,
        q.x,
        q.y,
        elevation(q),
        q.spec.w,
        q.spec.d,
        q.spec.h,
        q.qty,
        q.rotation,
      ]),
    物料: items
      .filter((i) => /^M-(LIGHT-01|TABLE|FLOWER-02|SIGN-01|PODIUM|FENCE|SOFA|PRINT)/.test(i.sku))
      .slice(0, 18)
      .map((i) => [i.sku, i.name]),
  };
  return JSON.stringify(content);
}
export async function prepareClientPack(p: Project, pt: PriceTable, progress: (n: string) => void) {
  const { runFullExport } = await import('../lib/export');
  const data = await runFullExport(p, pt, {
    clientCopy: true,
    includeReferences: false,
    onProgress: (info) => {
      if (info.status === 'running') progress(info.label);
    },
  });
  const entry = data.files.find((f) => f.type === 'zip');
  if (!data.ok || !data.nextProject || !entry?.blobUrl) throw Error(data.error || '未生成完整文件');
  if (!data.model?.renders.some((r) => r.region === 'scene'))
    throw Error('当前设备未生成最新 3D 效果图，请开启硬件加速后导出。');
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await (await fetch(entry.blobUrl)).arrayBuffer(), { checkCRC32: true });
  zip.remove('manifest.json');
  zip.file(
    '交付说明.txt',
    [
      p.name,
      '',
      p.plan?.themeTitle || '',
      '本次含税报价 ' + formatMoney(data.model.quote.summary.total),
      '',
      '查看顺序',
      '1. 先打开方案书，查看平面图、设计说明及现场示意。',
      '2. 解压后用浏览器打开「3D布置示意.html」，可旋转、缩放和切换视角。',
      '3. 报价单包含物料清单、尺寸、材质、单价和全部费用明细。',
      '',
      '图像为 AI 生成效果示意，现场尺寸、材质和执行条件以双方确认为准。',
    ].join('\r\n')
  );
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  return { next: data.nextProject, blob, name: entry.fileName.replace(/^交付包_/, '客户提案_') };
}

export function Studio({ project: p, initial, close }: { project: Project; initial: string; close: () => void }) {
  const pt = useAppStore((s) => s.priceTables.find((t) => t.id === p.priceTableId) || s.priceTables[0]);
  const [prompt, setPrompt] = useState(initial || examples[0]);
  const [visual, setVisual] = useState(true);
  const [busy, setBusy] = useState('');
  const [issue, setIssue] = useState('');
  const [draft, setDraft] = useState<ReturnType<typeof arrange>>();
  const [before, setBefore] = useState<ExportRenderItem[]>([]);
  const [after, setAfter] = useState<ExportRenderItem[]>([]);
  const [old, setOld] = useState(false);
  const [angle, setAngle] = useState(1);
  const [confirmed, setConfirmed] = useState(false);
  const [renderError, setRenderError] = useState('');
  const ref = useRef<AbortController>();
  const snapshot = useRef({ p, pt });
  const nav = useNavigate();
  const view = old || !draft ? before : after;
  const editRequest = (s: string) => {
    setPrompt(s);
    setDraft(undefined);
    setOld(false);
    setConfirmed(false);
    setAfter([]);
    setIssue('');
  };
  const chosen = (old ? undefined : draft?.p) || p;
  const stalls = chosen.points.filter((pt) => pt.materialSku === 'M-BOOTH-01').reduce((n, pt) => n + pt.qty, 0);
  const price = computeQuote(chosen, pt);
  const delta = toCents(price.summary.total) - toCents(computeQuote(p, pt).summary.total);
  const notes = useMemo(
    () => [...new Set([...(chosen.designNotes || []), ...reviewProject(chosen, pt)])],
    [chosen, pt]
  );
  const blocked =
    price.reconcile.status !== 'PASS' || validateLayout(chosen.points, chosen.venue).some((v) => v.level === 'ERROR');
  const check = () => {
    const current = useAppStore.getState();
    if (
      current.projects.find((x) => x.id === p.id) !== snapshot.current.p ||
      current.priceTables.find((x) => x.id === pt.id) !== snapshot.current.pt
    )
      throw Error('方案或价目已变化，请关闭后重新审阅。');
  };
  const preview = async (q: Project) => {
    const images = await proposalViews(q, true);
    if (!images.length) throw Error('未生成 3D 视图，请检查硬件加速。');
    return images;
  };
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        preview(p)
          .then((result) => {
            if (live) setBefore(result);
          })
          .catch((e) => {
            if (live) setRenderError(err(e));
          }),
      30
    );
    return () => {
      live = false;
      clearTimeout(t);
      ref.current?.abort();
    };
  }, [p]);
  async function generate(local = false) {
    const controller = new AbortController();
    ref.current = controller;
    setBusy(local ? '核对布置…' : visual ? 'DeepSeek 正在查看场景…' : 'DeepSeek 正在分析点位…');
    setIssue('');
    setConfirmed(false);
    try {
      check();
      const requested = prompt.trim();
      const images = visual && !local ? await Promise.all(before.slice(0, 2).map((v) => jpeg(v.pngDataUrl, 940))) : [];
      const intent = local
        ? {}
        : normalizedDesign(await askDesigner('revision', context(p, pt, requested), images, controller.signal));
      if (controller.signal.aborted) return;
      const result = arrange(
        p,
        pt,
        limitExtras(intent, requested, true),
        true,
        /精简|降本|压缩|压低|省钱|控制预算|节省/.test(requested)
      );
      if (local && !result.actions.length) throw Error('没有可自动调整的遮挡或费用项。可直接下载，或用 AI 深入看图。');
      setBusy('渲染修改后的方案…');
      const pictures = await preview(result.p);
      if (controller.signal.aborted) return;
      check();
      setDraft(result);
      setOld(false);
      setAfter(pictures);
    } catch (e) {
      if (!controller.signal.aborted) setIssue(err(e));
    } finally {
      setBusy('');
    }
  }
  async function finish(download: boolean) {
    setIssue('');
    try {
      check();
      if (download) {
        setBusy('正在生成客户提案…');
        const out = await prepareClientPack(chosen, pt, setBusy);
        check();
        const store = useAppStore.getState();
        if (draft) store.updateProject(p.id, () => chosen, { followRig: false });
        store.commitExport(p.id, out.next);
        downloadBlob(out.blob, out.name);
        store.addToast('客户提案已下载，内含报价。', 'success');
      } else if (draft) {
        useAppStore.getState().updateProject(p.id, () => chosen, { followRig: false });
        nav('/projects/' + p.id + '?tab=scene');
        useAppStore.getState().addToast('已应用设计，清单与报价已更新。可撤销。', 'success');
      }
      close();
    } catch (e) {
      setBusy('');
      setIssue(err(e));
    }
  }
  const canRun = !busy && !!prompt.trim() && (!visual || before.length > 0);
  const viewId = Math.min(angle, view.length - 1);
  const canDownload = !old && !busy && !blocked && (!notes.length || confirmed) && before.length > 0;
  return createPortal(
    <Modal
      size="xwide"
      open
      title="AI 看场与客户交付"
      icon="sparkles"
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <span className="left">{busy || '客户包包含方案书、点位图、效果图、3D 预览及含价清单'}</span>
          {busy && busy.startsWith('DeepSeek') && (
            <button className="btn btn-outline" onClick={() => ref.current?.abort()}>
              取消
            </button>
          )}
          {draft && (
            <button className="btn btn-outline" disabled={old || !!busy || blocked} onClick={() => finish(false)}>
              应用到 3D
            </button>
          )}
          <button className="btn btn-primary" disabled={!canDownload} onClick={() => finish(true)}>
            {draft ? '应用并下载客户包' : '下载当前客户包'}
          </button>
        </>
      }
    >
      <div className="ai-studio">
        <section>
          <div className="ai-toggle">
            {view.map((v, i) => (
              <button key={i} aria-pressed={viewId === i} onClick={() => setAngle(i)}>
                {['全景', '观众席', '逛展'][i]}
              </button>
            ))}
            {draft && (
              <button className="compare" disabled={!!busy} onClick={() => setOld(!old)}>
                {old ? '看修改后' : '对比原稿'}
              </button>
            )}
          </div>
          <div className="ai-image">
            {view[viewId] ? (
              <img src={view[viewId].pngDataUrl} alt={old ? '原稿示意' : '布置示意'} />
            ) : (
              <span>{renderError || '正在绘制当前场景…'}</span>
            )}
          </div>
          <div className="ai-metrics">
            <span>
              {old ? '原稿' : draft ? '改稿' : '当前'}含税合计<b>{formatMoney(price.summary.total)}</b>
            </span>
            <span>
              改稿差额
              <b>
                {delta > 0n ? '+' : ''}
                {formatMoney(centsToStr(delta))}
              </b>
            </span>
            <span>
              点位<b>{chosen.points.length}</b>
            </span>
            {stalls ? (
              <span>
                摊位<b>{stalls}</b>
              </span>
            ) : (
              <span>
                嘉宾席<b>{seatCount(chosen)}</b>
              </span>
            )}
          </div>
          <div className="ai-review">
            <b>{notes.length ? '交付前请确认' : '点位、通道和报价已核对'}</b>
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
            {notes.length > 0 && !blocked && !old && (
              <label>
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{' '}
                已核对上述提醒，按当前方案交付
              </label>
            )}
            {blocked && <p>请先处理场地或报价错误。</p>}
            {p.venue.photoFit?.share && <p>客户包将包含已授权的现场照片。</p>}
          </div>
        </section>
        <section>
          <b>希望怎么改？</b>
          <textarea
            aria-label="AI 改稿要求"
            className="textarea"
            rows={3}
            maxLength={600}
            disabled={!!busy}
            value={prompt}
            onChange={(e) => editRequest(e.target.value)}
          />
          <div className="ai-choices">
            {['交付前看场', '精简费用', '换成科技风'].map((t, i) => (
              <button key={i} disabled={!!busy} onClick={() => editRequest(examples[i])}>
                {t}
              </button>
            ))}
          </div>
          <label>
            <input type="checkbox" checked={visual} disabled={!!busy} onChange={(e) => setVisual(e.target.checked)} />{' '}
            同时查看全景与观众视角
          </label>
          <p className="ai-tip">
            点击 AI 改稿会把要求、主题、点位和勾选的示意图发给
            DeepSeek。画面包含自定义模型的外观。不会附带现场照片或报价。
          </p>
          <div className="row gap-sm">
            <button className="btn btn-accent" disabled={!canRun} onClick={() => generate()}>
              <Icon name="sparkles" size={16} />
              {busy ? '处理中…' : 'AI 看场改稿'}
            </button>
            <button className="btn btn-outline" disabled={!!busy} onClick={() => generate(true)}>
              本地优化
            </button>
          </div>
          {issue && (
            <p role="alert" className="t-danger">
              {issue}
            </p>
          )}
          {draft && !old && (
            <div className="design-idea">
              <b>{chosen.plan?.themeTitle}</b>
              <p>{chosen.brief.creative?.review}</p>
              {draft.actions.map((line, i) => (
                <p key={i}>✓ {line}</p>
              ))}
              <p>{chosen.brief.creative?.concept}</p>
              <button
                disabled={!!busy}
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setDraft(undefined);
                  setAfter([]);
                  setOld(false);
                  setConfirmed(false);
                }}
              >
                放弃这版修改
              </button>
            </div>
          )}
        </section>
      </div>
    </Modal>,
    document.body
  );
}
