// 新建项目向导：① 上传底图/登记来源 → ② 需求解析与 Brief 确认 → ③ 模板/标定/约束/费用 → 生成
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AssetMeta, Brief, FeeRow, RenderRegion } from '../types';
import { RENDER_REGIONS, eventTypeLabel, styleMeta } from '../lib/constants';
import { getTemplate, recommendTemplate } from '../lib/layoutTemplates';
import { defaultBrief, validateBrief } from '../lib/briefParser';
import type { BriefQuestion } from '../lib/briefParser';
import { centsToStr, formatMoney, mulQtyPrice, toMoneyStr } from '../lib/money';
import { useAppStore } from '../store/useAppStore';
import { Icon } from '../components/Icons';
import { Step1Source } from './new/Step1Source';
import { Step2Brief } from './new/Step2Brief';
import { Step3Calibrate, type CalibState } from './new/Step3Calibrate';
import { createAutoPlan, defaultFeeRows } from './new/helpers';

const STEPS = [
  { no: '01', title: '素材来源', sub: '平面图与现场照片' },
  { no: '02', title: '需求确认', sub: '解析原文并补齐' },
  { no: '03', title: '标定与约束', sub: '模板 / 比例尺 / 费用' },
];

export function NewProjectPage() {
  const navigate = useNavigate();
  const addToast = useAppStore((s) => s.addToast);
  const addLog = useAppStore((s) => s.addLog);
  const createProjectFromDraft = useAppStore((s) => s.createProjectFromDraft);
  const addProject = useAppStore((s) => s.addProject);
  const generateProject = useAppStore((s) => s.generateProject);
  const clientNameDefault = useAppStore((s) => s.settings.clientNameDefault);

  const [step, setStep] = useState(1);
  useEffect(() => {
    document.querySelector('.content-scroll')?.scrollTo(0, 0);
  }, [step]);
  const [planMeta, setPlanMeta] = useState<AssetMeta | null>(null);
  const [planAuto, setPlanAuto] = useState(false);
  const [photos, setPhotos] = useState<AssetMeta[]>([]);
  const [templateKey, setTemplateKey] = useState<string>(() => recommendTemplate('opening', 'indoor'));
  const [tplTouched, setTplTouched] = useState(false);
  const [rawText, setRawText] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [questions, setQuestions] = useState<BriefQuestion[]>([]);
  const [brief, setBriefRaw] = useState<Brief>(() => {
    const b = defaultBrief();
    if (clientNameDefault.trim()) {
      b.clientName = clientNameDefault.trim();
      b.sourceMap.clientName = 'manual';
    }
    return b;
  });
  const [calib, setCalib] = useState<CalibState>({ p1: null, p2: null, lengthM: '18' });
  const [renderRegions, setRenderRegions] = useState<RenderRegion[]>(RENDER_REGIONS.map((r) => r.value));
  const [feeRows, setFeeRows] = useState<FeeRow[]>(() => defaultFeeRows());
  const [designing, setDesigning] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const tpl = getTemplate(templateKey);
  const recommendedKey = recommendTemplate(brief.eventType, brief.venueType);

  // Brief 编辑时若用户尚未手动选过模板，则自动跟随推荐模板
  const setBrief = (next: Brief) => {
    setBriefRaw(next);
    if (!tplTouched) {
      const rec = recommendTemplate(next.eventType, next.venueType);
      if (rec !== templateKey) {
        setTemplateKey(rec);
        setCalib((c) => ({ ...c, p1: null, p2: null, lengthM: String(getTemplate(rec).refW) }));
      }
    }
  };

  const handleSelectTemplate = async (key: string) => {
    const t = getTemplate(key);
    setTplTouched(true);
    setTemplateKey(key);
    setCalib({ p1: null, p2: null, lengthM: String(t.refW) });
    if (planAuto) {
      try {
        const meta = await createAutoPlan(t);
        setPlanMeta(meta);
        addToast(`已切换为「${t.label}」，示例底图已按 ${t.refW}×${t.refH} m 重绘`, 'success');
      } catch (e) {
        addToast(e instanceof Error ? e.message : '示例底图重绘失败', 'error');
      }
    } else {
      addToast(`已切换为「${t.label}」，请重新标定比例尺`, 'info');
    }
  };

  const feesTotalCents = useMemo(() => {
    return feeRows.reduce((sum, r) => {
      try {
        if (!/^\d+(\.\d{1,2})?$/.test(r.qty.trim())) return sum;
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(r.unitPrice.trim())) return sum;
        return sum + mulQtyPrice(r.qty.trim(), r.unitPrice.trim());
      } catch {
        return sum;
      }
    }, 0n);
  }, [feeRows]);

  const calibValid = !!(
    calib.p1 &&
    calib.p2 &&
    (calib.p1[0] !== calib.p2[0] || calib.p1[1] !== calib.p2[1]) &&
    Number.isFinite(Number(calib.lengthM)) &&
    Number(calib.lengthM) > 0 &&
    Number(calib.lengthM) <= 800
  );

  const goNext = async () => {
    if (step === 1) {
      if (!planMeta) {
        addToast('请先上传场地平面图，或使用自绘示例底图', 'warn');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      const err = validateBrief(brief);
      if (err) {
        addToast(err, 'error');
        return;
      }
      if (planAuto && planMeta?.name !== `示例底图_${tpl.key}.png`) {
        try {
          setPlanMeta(await createAutoPlan(tpl));
          setCalib({ p1: null, p2: null, lengthM: String(tpl.refW) });
        } catch {
          addToast('示例底图重绘失败，请返回检查底图', 'error');
          return;
        }
      }
      setBriefRaw({ ...brief, confirmed: true, rawText });
      addToast('需求已确认，请完成比例尺标定与费用确认', 'success');
      setStep(3);
    }
  };
  const goPrev = () => setStep((s) => Math.max(1, s - 1));

  const submit = async () => {
    if (submitting) return;
    if (!planMeta) {
      addToast('缺少平面图素材，请返回第 1 步', 'error');
      setStep(1);
      return;
    }
    const be = validateBrief(brief);
    if (be) {
      addToast(be, 'error');
      setStep(2);
      return;
    }
    if (!calibValid || !calib.p1 || !calib.p2) {
      addToast('请先在平面图上完成比例尺标定（A、B 两点与实际距离）', 'error');
      return;
    }
    if (renderRegions.length < 1) {
      addToast('至少选择 1 个效果图区域', 'error');
      return;
    }
    for (let i = 0; i < feeRows.length; i++) {
      const r = feeRows[i];
      if (!r.name.trim()) {
        addToast(`第 ${i + 1} 行费用缺少名称`, 'error');
        return;
      }
      if (!/^\d+(\.\d{1,2})?$/.test(r.qty.trim()) || Number(r.qty) <= 0) {
        addToast(`第 ${i + 1} 行费用「${r.name}」数量不合法`, 'error');
        return;
      }
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(r.unitPrice.trim())) {
        addToast(`第 ${i + 1} 行费用「${r.name}」单价不合法`, 'error');
        return;
      }
      if (!r.remark.trim()) {
        addToast(`第 ${i + 1} 行费用「${r.name}」缺少必填备注`, 'error');
        return;
      }
    }
    setSubmitting(true);
    try {
      const lenNum = Number(calib.lengthM);
      const dist = Math.hypot(calib.p2[0] - calib.p1[0], calib.p2[1] - calib.p1[1]);
      // 以整张底图为场地边界。示例图的整数像素舍入不应改变模板米数。
      const measured = (px: number, ref: number) => {
        const metres = (px * lenNum) / dist;
        return planAuto && Math.abs(metres - ref) < 0.01 ? ref : Math.round(metres * 1000) / 1000;
      };
      const width = measured(planMeta.width, tpl.refW),
        depth = measured(planMeta.height, tpl.refH);
      if (width <= 0 || depth <= 0) throw new Error('标定尺寸不足，请重新选择两端点和实际距离');
      const normalizedFees: FeeRow[] = feeRows.map((r) => ({
        ...r,
        name: r.name.trim(),
        spec: r.spec.trim(),
        qty: toMoneyStr(r.qty.trim()),
        unitPrice: toMoneyStr(r.unitPrice.trim()),
        remark: r.remark.trim(),
      }));
      const project = createProjectFromDraft({
        brief: { ...brief, rawText, confirmed: true },
        templateKey,
        planAssetId: planMeta.id,
        planMeta,
        photoMetas: photos,
        boundary: [
          [0, 0],
          [width, 0],
          [width, depth],
          [0, depth],
        ],
        imageWidthPx: planMeta.width,
        imageHeightPx: planMeta.height,
        calibration: {
          p1: calib.p1,
          p2: calib.p2,
          lengthM: lenNum,
          pxPerMeter: dist / lenNum,
        },
        feeRows: normalizedFees,
        renderRegions,
      });
      addProject(project);
      addLog('info', 'project', `新建项目「${project.name}」（${project.code}），模板：${tpl.label}`);
      addToast('项目已创建，正在生成布置方案…', 'success');
      navigate(`/projects/${project.id}?tab=scene`);
      void generateProject(project.id, { templateKey });
    } catch (e) {
      addToast(e instanceof Error ? e.message : '创建项目失败', 'error');
      setSubmitting(false);
    }
  };

  const style = styleMeta(brief.style);

  return (
    <div className="page">
      <div className="wz-head">
        <div className="grow">
          <h1 className="page-title serif">新建布置方案</h1>
        </div>
        <button className="btn btn-ghost" onClick={() => navigate('/')}>
          <Icon name="chevronLeft" size={15} /> 返回项目列表
        </button>
      </div>

      <div className="wz-steps">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const done = step > n;
          const active = step === n;
          return (
            <div
              key={s.no}
              style={{ display: 'flex', alignItems: 'center', flex: i < STEPS.length - 1 ? 1 : '0 0 auto' }}
            >
              <button
                type="button"
                className={`wz-step${active ? ' active' : ''}${done ? ' done' : ''}`}
                onClick={() => {
                  if (done) setStep(n);
                }}
                style={{ cursor: done ? 'pointer' : 'default' }}
              >
                <span className="wz-step-no">{done ? <Icon name="check" size={14} /> : s.no}</span>
                <span className="wz-step-label">
                  <b>{s.title}</b>
                  <span>{s.sub}</span>
                </span>
              </button>
              {i < STEPS.length - 1 && <span className="wz-step-line" />}
            </div>
          );
        })}
      </div>

      <div className="wz-layout">
        <div className="wz-main">
          {step === 1 && (
            <Step1Source
              planMeta={planMeta}
              setPlanMeta={(m) => {
                setPlanMeta(m);
                if (m) {
                  setCalib((c) => (c.p1 || c.p2 ? c : { ...c, lengthM: String(getTemplate(templateKey).refW) }));
                }
              }}
              planAuto={planAuto}
              setPlanAuto={(b) => {
                setPlanAuto(b);
                if (b) setTplTouched(false);
              }}
              photos={photos}
              setPhotos={setPhotos}
              templateKey={templateKey}
            />
          )}
          {step === 2 && (
            <Step2Brief
              setDesigning={setDesigning}
              planId={!planAuto ? planMeta?.id : undefined}
              photoId={photos[0]?.id}
              brief={brief}
              setBrief={setBrief}
              rawText={rawText}
              setRawText={setRawText}
              hits={hits}
              setHits={setHits}
              questions={questions}
              setQuestions={setQuestions}
            />
          )}
          {step === 3 && (
            <Step3Calibrate
              templateKey={templateKey}
              onSelectTemplate={handleSelectTemplate}
              planMeta={planMeta}
              planAuto={planAuto}
              recommendedKey={recommendedKey}
              calib={calib}
              setCalib={setCalib}
              renderRegions={renderRegions}
              setRenderRegions={setRenderRegions}
              feeRows={feeRows}
              setFeeRows={setFeeRows}
              brief={brief}
            />
          )}
        </div>

        <aside className="wz-side">
          <div className="card">
            <div className="card-head">
              <div className="card-title">当前配置</div>
            </div>
            <div className="card-body">
              <div className="wz-summary-line">
                <span>平面底图</span>
                <b>
                  {planMeta ? (
                    planMeta.sourceType === 'sample' ? (
                      '自绘示例底图'
                    ) : (
                      '已登记'
                    )
                  ) : (
                    <span className="t-warn">未选择</span>
                  )}
                </b>
              </div>
              {planMeta && !planAuto && (
                <div className="hint" style={{ marginTop: -4, marginBottom: 8 }}>
                  {planMeta.width}×{planMeta.height}px · {planMeta.name}
                </div>
              )}
              <div className="wz-summary-line">
                <span>现场照片</span>
                <b>{photos.length} 张</b>
              </div>
              <div className="wz-summary-line">
                <span>布局模板</span>
                <b>{tpl.label}</b>
              </div>
              <div className="wz-summary-line">
                <span>模板尺寸</span>
                <b className="mono">
                  {tpl.refW}×{tpl.refH} m
                </b>
              </div>
              <div className="wz-summary-line">
                <span>比例尺标定</span>
                <b>{calibValid ? <span className="t-success">已完成</span> : <span className="t-warn">待标定</span>}</b>
              </div>
              <div className="wz-summary-line">
                <span>效果图区域</span>
                <b>{renderRegions.length} 个</b>
              </div>
              <div className="wz-summary-line">
                <span>人工与运输</span>
                <b className="mono">{feeRows.length} 项</b>
              </div>
              <div className="wz-summary-line total">
                <span>费用小计</span>
                <b className="mono">{formatMoney(centsToStr(feesTotalCents))}</b>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <div className="card-title">需求摘要</div>
            </div>
            <div className="card-body">
              <div className="wz-summary-line">
                <span>项目名称</span>
                <b style={{ maxWidth: 190, textAlign: 'right' }}>{brief.projectName.trim() || '未填写'}</b>
              </div>
              <div className="wz-summary-line">
                <span>活动类型</span>
                <b>{eventTypeLabel(brief.eventType)}</b>
              </div>
              <div className="wz-summary-line">
                <span>场地 / 日期</span>
                <b>
                  {brief.venueType === 'indoor' ? '室内' : '户外'} · {brief.date || '待定'}
                </b>
              </div>
              <div className="wz-summary-line">
                <span>人数</span>
                <b className="mono">{brief.headcount || '—'} 人</b>
              </div>
              <div className="wz-summary-line">
                <span>预算上限</span>
                <b className="mono">{brief.budget ? formatMoney(brief.budget) : '未设上限'}</b>
              </div>
              <div className="wz-summary-line">
                <span>风格</span>
                <b>
                  <span className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
                    <i
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        display: 'inline-block',
                        background: style.palette[0],
                      }}
                    />
                    {style.label}
                  </span>
                </b>
              </div>
            </div>
          </div>

          <p className="small muted">素材保存在本机。生成后可在「场地还原」中对齐照片和图纸。</p>
        </aside>
      </div>

      <div className="wz-foot">
        <div className="row gap-sm">
          <button className="btn btn-outline" onClick={() => navigate('/')}>
            取消
          </button>
          {step > 1 && (
            <button className="btn btn-ghost" onClick={goPrev}>
              <Icon name="chevronLeft" size={15} /> 上一步
            </button>
          )}
        </div>
        <div className="row gap-sm">
          <span className="small muted">第 {step} / 3 步</span>
          {step < 3 ? (
            <button className="btn btn-primary" onClick={goNext} disabled={designing}>
              下一步 <Icon name="chevronRight" size={15} />
            </button>
          ) : (
            <button className="btn btn-accent btn-lg" onClick={submit} disabled={submitting}>
              <Icon name="sparkles" size={16} /> {submitting ? '正在创建…' : '生成布置方案'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
