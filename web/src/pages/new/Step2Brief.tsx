// 向导第 2 步：粘贴需求原文 → 结构化 Brief 确认、追问补齐与字段来源追踪
import { useState, useEffect, useRef } from 'react';
import { briefDesign } from '../../lib/creative';
import type { Brief, EventType, FieldSource, StyleKey, VenueType } from '../../types';
import type { BriefQuestion } from '../../lib/briefParser';
import { parseBriefText, validateBrief } from '../../lib/briefParser';
import { EVENT_TYPES, STYLES, VENUE_TYPES, eventTypeLabel } from '../../lib/constants';
import { Icon } from '../../components/Icons';
import { useAppStore } from '../../store/useAppStore';

const SAMPLE_TEXT =
  '我们是滨江新区管委会，计划 2026 年 12 月 28 日在市民中心一楼大厅办一场开幕式，大约 160 人参加，预算 3 万元以内，想要庄重大气一点的红金风格。主背景板不要出现广告极限词，领导致辞台预留 4 个话筒位。';

function SrcTag({ src }: { src?: FieldSource }) {
  if (!src) return null;
  if (src === 'ai')
    return (
      <span className="badge t-info" style={{ fontWeight: 500 }}>
        自动识别
      </span>
    );
  if (src === 'manual')
    return (
      <span className="badge t-accent" style={{ fontWeight: 500 }}>
        手动修改
      </span>
    );
  return (
    <span className="badge t-neutral" style={{ fontWeight: 500 }}>
      默认值
    </span>
  );
}

export function Step2Brief({
  planId,
  photoId,
  setDesigning,
  brief,
  setBrief,
  rawText,
  setRawText,
  hits,
  setHits,
  questions,
  setQuestions,
}: {
  planId?: string;
  photoId?: string;
  setDesigning: (active: boolean) => void;
  brief: Brief;
  setBrief: (next: Brief) => void;
  rawText: string;
  setRawText: (v: string) => void;
  hits: string[];
  setHits: (v: string[]) => void;
  questions: BriefQuestion[];
  setQuestions: (v: BriefQuestion[]) => void;
}) {
  const addToast = useAppStore((s) => s.addToast);
  const addLog = useAppStore((s) => s.addLog);
  const err = validateBrief(brief);
  const [useImages, setUseImages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const latest = useRef(brief);
  latest.current = brief;
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
      setDesigning(false);
    },
    []
  );
  const draft = async () => {
    if (!rawText.trim() || busy) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setDesigning(true);
    setIssue('');
    try {
      const ids = useImages ? [planId, photoId].filter((x): x is string => !!x) : [];
      const r = await briefDesign(rawText, brief, ids, task.signal);
      if (task.signal.aborted) return;
      if (latest.current !== brief) {
        setIssue('策划时需求表单已修改，已保留手动输入。请重新策划。');
        return;
      }
      setBrief(r.brief);
      setHits(r.hits);
      setQuestions(r.questions);
      addToast('已拟定主视觉和动线，请确认需求后生成布置。', 'success');
    } catch (e) {
      if (!task.signal.aborted) setIssue((e instanceof Error ? e.message : '设计未完成') + '。可重试或使用本地解析。');
    } finally {
      setBusy(false);
      setDesigning(false);
    }
  };

  const patch = <K extends keyof Brief>(field: K, value: Brief[K], markManual = true) => {
    setBrief({
      ...brief,
      ...(field === 'style' && brief.creative
        ? { creative: { ...brief.creative, color: undefined, lightColor: undefined, style: undefined } }
        : {}),
      [field]: value,
      confirmed: false,
      sourceMap: markManual ? { ...brief.sourceMap, [field]: 'manual' } : brief.sourceMap,
    });
  };

  const runParse = () => {
    if (!rawText.trim()) {
      addToast('请先粘贴或输入一段活动需求原文', 'warn');
      return;
    }
    const r = parseBriefText(rawText, brief);
    const b: Brief = { ...r.brief, creative: undefined, confirmed: false };
    setIssue('');
    if (!b.projectName.trim()) {
      b.projectName = `${b.clientName ? `${b.clientName} · ` : ''}${eventTypeLabel(b.eventType)}布置方案`;
    }
    setBrief(b);
    setHits(r.hits);
    setQuestions(r.questions);
    addToast(`解析完成：识别到 ${r.hits.length} 项信息，仍有 ${r.questions.length} 个待确认问题`, 'success');
    addLog('info', 'brief', `解析需求原文，命中 ${r.hits.length} 项，追问 ${r.questions.length} 项`);
  };

  const answerQuestion = (q: BriefQuestion, value: string) => {
    let val: string | number = value;
    if (q.field === 'headcount') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 5000) {
        addToast('人数需为 1–5000 的整数', 'error');
        return;
      }
      val = n;
    }
    patch(q.field, val as never);
    setQuestions(questions.filter((x) => x.field !== q.field));
  };

  return (
    <div className="wz-brief-grid">
      <div className="wz-main">
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">需求原文</div>
              <div className="card-sub">粘贴客户消息。AI 会拟定舞台标题、配色、动线和设备清单。</div>
            </div>
          </div>
          <div className="card-body">
            <textarea
              className="textarea"
              disabled={busy}
              rows={6}
              placeholder="例如：12 月 28 日在市民中心办开幕式，约 160 人，预算 3 万，庄重大气红金风格…"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (brief.creative) setBrief({ ...brief, creative: undefined });
              }}
            />
            <div className="row between wrap" style={{ marginTop: 10 }}>
              <button
                disabled={busy}
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setRawText(SAMPLE_TEXT);
                  setIssue('');
                  if (brief.creative) setBrief({ ...brief, creative: undefined });
                  addToast('已填入示例需求，可用 AI 策划初稿', 'info');
                }}
              >
                <Icon name="file" size={13} /> 填入示例需求
              </button>
              <div className="row gap-sm">
                {rawText && (
                  <button
                    disabled={busy}
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setRawText('');
                      setIssue('');
                      if (brief.creative) setBrief({ ...brief, creative: undefined });
                      setHits([]);
                    }}
                  >
                    清空原文
                  </button>
                )}
                <button disabled={busy} className="btn btn-outline" onClick={runParse}>
                  本地解析需求
                </button>
              </div>
            </div>
            <div className="design-brief">
              {(planId || photoId) && (
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={useImages}
                    onChange={(e) => setUseImages(e.target.checked)}
                  />{' '}
                  同时分析{planId ? '平面图' : ''}
                  {planId && photoId ? '和' : ''}
                  {photoId ? '首张场地照片' : ''}
                </label>
              )}
              <p>点击 AI 策划会将这段需求{useImages ? '和选中的缩略图' : ''}发送给 DeepSeek。</p>
              {busy ? (
                <button className="btn btn-outline" onClick={() => controller.current?.abort()}>
                  策划中… 取消
                </button>
              ) : (
                <button className="btn btn-accent" disabled={!rawText.trim()} onClick={draft}>
                  <Icon name="sparkles" size={16} /> AI 策划初稿
                </button>
              )}
              {issue && (
                <p role="alert" className="t-danger">
                  {issue}
                </p>
              )}
              {brief.creative && (
                <div className="design-idea">
                  <b>舞台主标题</b>
                  <input
                    className="input"
                    aria-label="舞台主标题"
                    maxLength={20}
                    value={brief.creative.title || ''}
                    onChange={(e) => patch('creative', { ...brief.creative, title: e.target.value })}
                  />
                  <input
                    className="input"
                    aria-label="舞台副标题"
                    maxLength={26}
                    value={brief.creative.subtitle || ''}
                    onChange={(e) => patch('creative', { ...brief.creative, subtitle: e.target.value })}
                  />
                  <p>{brief.creative.concept}</p>
                  <p>{brief.creative.route}</p>
                  {brief.creative.stations?.length && <p>{brief.creative.stations.join(' · ')}</p>}
                  {brief.creative.seats && <p>目标嘉宾席 {brief.creative.seats} 个</p>}
                  <small>{brief.creative.review}</small>
                </div>
              )}
            </div>
            {hits.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="label" style={{ marginBottom: 6 }}>
                  本次解析命中（{hits.length} 项）
                </div>
                <div className="hits">
                  {hits.map((h, i) => (
                    <span className="hit-chip" key={i} title={h}>
                      <Icon name="check" size={11} /> {h}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {questions.length > 0 && (
          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">待确认追问（{questions.length}）</div>
                <div className="card-sub">点选一个答案即可一键补全对应字段，也可直接在右侧表单修改</div>
              </div>
              <span className="badge t-warn">建议补齐</span>
            </div>
            <div className="card-body">
              {questions.map((q) => (
                <div className="q-card" key={q.field}>
                  <div className="q-head">
                    <Icon name="info" size={14} /> {q.label}
                  </div>
                  <div className="q-text">{q.question}</div>
                  <div className="q-chips">
                    {q.chips.map((c) => (
                      <button className="q-chip" key={c.label} onClick={() => answerQuestion(q, c.value)}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="wz-main">
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">确认活动需求</div>
              <div className="card-sub">核对自动填写的内容，必要时可直接修改。</div>
            </div>
          </div>
          <div className="card-body">
            <div className="field">
              <label className="label req">
                项目名称 <SrcTag src={brief.sourceMap.projectName} />
              </label>
              <input
                className={`input${!brief.projectName.trim() ? ' invalid' : ''}`}
                placeholder="如：滨江新区市民中心 · 开幕式布置"
                value={brief.projectName}
                onChange={(e) => patch('projectName', e.target.value)}
              />
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="label">
                  活动类型 <SrcTag src={brief.sourceMap.eventType} />
                </label>
                <select
                  className="select"
                  value={brief.eventType}
                  onChange={(e) => patch('eventType', e.target.value as EventType)}
                >
                  {EVENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label">
                  场地类型 <SrcTag src={brief.sourceMap.venueType} />
                </label>
                <select
                  className="select"
                  value={brief.venueType}
                  onChange={(e) => patch('venueType', e.target.value as VenueType)}
                >
                  {VENUE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="label">
                  活动日期 <SrcTag src={brief.sourceMap.date} />
                </label>
                <input
                  className="input"
                  type="date"
                  value={brief.date}
                  onChange={(e) => patch('date', e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label">
                  人数规模（人）
                  <SrcTag src={brief.sourceMap.headcount} />
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={5000}
                  step={1}
                  value={Number.isFinite(brief.headcount) ? brief.headcount : ''}
                  onChange={(e) => {
                    const n = e.target.value === '' ? 0 : Number(e.target.value);
                    patch('headcount', Number.isFinite(n) ? Math.round(n) : 0);
                  }}
                />
                {brief.headcount > 0 && brief.headcount < 30 && (
                  <div className="hint">人数少于 30 人，按小型活动处理，部分布局模板可能偏大。</div>
                )}
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label className="label">
                  预算上限（元）
                  <SrcTag src={brief.sourceMap.budget} />
                </label>
                <div className="input-wrap prefix">
                  <input
                    className="input mono"
                    inputMode="decimal"
                    placeholder="留空表示不设上限"
                    value={brief.budget}
                    onChange={(e) => patch('budget', e.target.value.replace(/[^\d.]/g, ''))}
                  />
                </div>
                {brief.budget && !/^\d{1,9}(\.\d{1,2})?$/.test(brief.budget) && (
                  <div className="error-text">预算格式不正确（最多 9 位整数、2 位小数）</div>
                )}
              </div>
              <div className="field">
                <label className="label">
                  客户 / 主办方 <SrcTag src={brief.sourceMap.clientName} />
                </label>
                <input
                  className="input"
                  placeholder="如：滨江新区管委会"
                  value={brief.clientName}
                  onChange={(e) => patch('clientName', e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label className="label">
                风格倾向 <SrcTag src={brief.sourceMap.style} />
              </label>
              <div className="style-grid">
                {STYLES.map((s) => (
                  <button
                    type="button"
                    key={s.value}
                    className={`style-card${brief.style === s.value ? ' active' : ''}`}
                    onClick={() => patch('style', s.value as StyleKey)}
                  >
                    <div className="style-swatches">
                      {s.palette.map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))}
                    </div>
                    <b>{s.label}</b>
                    <span>{s.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label className="label">
                特殊要求 / 禁忌 <SrcTag src={brief.sourceMap.special} />
              </label>
              <textarea
                className="textarea"
                rows={3}
                placeholder="如：领导致辞台预留 4 个话筒位；主背景板不得出现广告极限词"
                value={brief.special}
                onChange={(e) => patch('special', e.target.value)}
              />
            </div>

            {err && (
              <div className="error-text" style={{ marginTop: 10 }}>
                <Icon name="alert" size={13} /> {err}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
