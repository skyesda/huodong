// 全局对话命令栏：自然语言改稿（尺寸/数量/旋转/移动/换物料/删除/折扣/预算/主题）
// 支持 Ctrl+K 聚焦、补丁结果预览与一键撤销
import { useEffect, useRef, useState } from 'react';
import type { Project } from '../types';
import { useAppStore } from '../store/useAppStore';
import { HINTS } from '../lib/commands';
import { Icon } from './Icons';
import { Studio } from './Studio';
import { useNavigate } from 'react-router-dom';

interface CmdResult {
  ok: boolean;
  summary: string;
  error?: string;
  changes?: string[];
}

export function CommandBar({ project }: { project: Project }) {
  const navigate = useNavigate();
  const applyDialogCommand = useAppStore((s) => s.applyDialogCommand);
  const undo = useAppStore((s) => s.undo);
  const addToast = useAppStore((s) => s.addToast);
  const [studio, setStudio] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [text, setText] = useState('');
  const [pop, setPop] = useState<'none' | 'hints' | 'result'>('none');
  const [result, setResult] = useState<CmdResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const editable = ['EDITING', 'EXPORTED'].includes(project.status);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!editable) return;
        setExpanded(true);
        setPop((p) => (p === 'hints' ? 'none' : 'hints'));
        window.setTimeout(() => inputRef.current?.focus(), 30);
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
        setPop('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable]);

  useEffect(() => {
    const show = () => {
      setExpanded(true);
      setStudio(true);
      setPop('none');
    };
    window.addEventListener('eventdraft:studio', show);
    return () => window.removeEventListener('eventdraft:studio', show);
  }, []);
  if (!editable) return null;

  const submit = () => {
    const raw = text.trim();
    if (!raw) {
      setPop('hints');
      return;
    }
    if (/^(AI|智能|帮我优化|仔细看|检查场景|交付前)/i.test(raw)) {
      setStudio(true);
      setPop('none');
      return;
    }
    const res = applyDialogCommand(project.id, raw);
    setResult(res);
    setPop('result');
    if (res.ok) setText('');
    if (res.ok) {
      if (res.showScene) {
        navigate(`/projects/${project.id}?tab=scene`);
        setPop('none');
      }
      addToast(`已应用：${res.summary}`, 'success');
    }
  };

  const applyHint = (h: string) => {
    // 去掉示例前缀（如“主舞台加宽到 8 米”直接填入）
    setText(h);
    setPop('none');
    inputRef.current?.focus();
  };

  if (!expanded) {
    return (
      <div className="cmdbar" style={{ display: 'flex', justifyContent: 'center' }}>
        <button className="cmdbar-collapsed" onClick={() => setExpanded(true)} title="展开对话改稿命令栏（Ctrl+K）">
          <Icon name="sparkles" size={15} style={{ color: '#f0a37c' }} />
          对话改稿
          <span className="kbd">Ctrl</span>
          <span className="kbd">K</span>
        </button>
      </div>
    );
  }

  return (
    <div className="cmdbar">
      {studio && <Studio key={project.id} project={project} initial={text} close={() => setStudio(false)} />}
      <div className="cmdbar-shell">
        {pop !== 'none' && (
          <div className="cmdbar-pop">
            {pop === 'hints' && (
              <>
                <div className="cp-title">试试这样说 · 点击填入</div>
                <div className="hint-chips">
                  {HINTS.map((h) => (
                    <button key={h} className="hint-chip" onClick={() => applyHint(h)}>
                      {h}
                    </button>
                  ))}
                </div>
              </>
            )}
            {pop === 'result' && result && (
              <>
                <div className="cp-title">{result.ok ? '调整已生效，可继续修改或撤销' : '未能理解这条指令'}</div>
                <div className={`cmd-result ${result.ok ? 'ok' : 'fail'}`} style={{ padding: '0 0 4px 0' }}>
                  <span className="cr-mark">
                    <Icon name={result.ok ? 'check' : 'alert'} size={15} />
                  </span>
                  <span>{result.ok ? result.summary : (result.error ?? result.summary)}</span>
                  {result.ok && result.changes && result.changes.length > 0 && (
                    <span className="cr-changes">
                      {result.changes.map((c, i) => (
                        <span key={i} className="cr-change">
                          {c}
                        </span>
                      ))}
                    </span>
                  )}
                  {result.ok && (
                    <button
                      className="cmd-undo-btn"
                      onClick={() => {
                        undo(project.id);
                        setResult(null);
                        setPop('none');
                        addToast('已撤销上一步改稿', 'info');
                      }}
                    >
                      撤销这一步
                    </button>
                  )}
                  {!result.ok && (
                    <button
                      className="cmd-undo-btn"
                      onClick={() => {
                        setStudio(true);
                        setPop('none');
                      }}
                    >
                      交给 AI 改稿
                    </button>
                  )}
                  {!result.ok && (
                    <button
                      className="cmd-undo-btn"
                      onClick={() => {
                        setPop('hints');
                        setResult(null);
                      }}
                    >
                      查看可用的说法
                    </button>
                  )}
                  <button
                    className="cmd-undo-btn"
                    style={{ marginLeft: 'auto', color: '#8ea3bb' }}
                    onClick={() => {
                      setPop('none');
                      setResult(null);
                    }}
                  >
                    收起
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="cmdbar-row">
          <button
            type="button"
            className="studio-open"
            onClick={() => {
              setStudio(true);
              setPop('none');
            }}
          >
            <Icon name="sparkles" size={16} />
            AI 看场
          </button>
          <input
            ref={inputRef}
            className="cmdbar-input"
            value={text}
            placeholder="试试「生成 3D 布置方案」「主舞台宽 9 米」或让 AI 看场改稿"
            onChange={(e) => {
              setText(e.target.value);
              if (pop === 'result') setPop('none');
            }}
            onFocus={() => {
              if (!text.trim()) setPop((p) => (p === 'result' ? p : 'hints'));
            }}
            onBlur={(e) => {
              if (!e.relatedTarget?.closest('.cmdbar')) setPop('none');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
              if (e.key === 'Escape') {
                (e.target as HTMLInputElement).blur();
                if (!text.trim()) setPop('none');
              }
            }}
          />
          <button
            className="btn btn-ghost btn-icon btn-sm"
            style={{ color: '#8ea3bb' }}
            title="查看示例指令"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setPop(pop === 'hints' ? 'none' : 'hints')}
          >
            <Icon name="command" size={16} />
          </button>
          <button className="cmdbar-send" onClick={submit} disabled={!text.trim()} title="应用改稿（Enter）">
            <Icon name="sparkles" size={14} />
            改稿
          </button>
          <button
            className="cmdbar-close"
            title="收起命令栏"
            onClick={() => {
              setExpanded(false);
              setPop('none');
            }}
          >
            <Icon name="chevronDown" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
