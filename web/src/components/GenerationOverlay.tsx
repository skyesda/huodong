// 生成过程遮罩：8 阶段流水线实时状态（解析→排布→几何→方案→效果图→BOM→报价→对账）
import type { Project } from '../types';
import { Icon } from './Icons';

export function GenerationOverlay({
  project,
  onRetry,
  onDismiss,
}: {
  project: Project;
  onRetry: () => void;
  onDismiss?: () => void;
}) {
  const job = project.job;
  if (!job) return null;
  if (project.status !== 'GENERATING' && project.status !== 'FAILED') return null;

  const stages = job.stages;
  const done = stages.filter((s) => s.status === 'DONE').length;
  const total = stages.length || 8;
  const failedStage = stages.find((s) => s.status === 'FAILED');
  const isFailed = project.status === 'FAILED' || job.status === 'FAILED';
  const pct = Math.round((done / total) * 100);

  return (
    <div className="gen-overlay" role="dialog" aria-modal="true" aria-label="方案生成中">
      <div className="gen-card fade-up">
        <div className="gen-title">{isFailed ? '生成中断，方案尚未完成' : `正在为「${project.name}」布置方案…`}</div>
        <div className="gen-sub">
          {isFailed ? '已保留完成的内容。处理下方问题后请重试。' : '正在安排点位、检查通道并核算物料和报价。'}
        </div>

        <div className="gen-progress">
          <i style={{ width: `${pct}%` }} />
        </div>

        <div className="gen-stages">
          {stages.map((s, i) => {
            const cls = s.status;
            return (
              <div key={s.key} className={`stage-item ${cls}`}>
                <span className="st-ico">
                  {s.status === 'DONE' && <Icon name="check" size={13} strokeWidth={2.4} />}
                  {s.status === 'RUNNING' && <Icon name="refresh" size={13} className="spin" />}
                  {s.status === 'FAILED' && <Icon name="x" size={13} strokeWidth={2.4} />}
                  {s.status === 'PENDING' && <span>{String(i + 1).padStart(2, '0')}</span>}
                </span>
                <span className="st-name">
                  <span>
                    {s.label}
                    {s.status === 'RUNNING' && (
                      <span style={{ color: '#f0a37c', marginLeft: 6, fontSize: 11.5 }}>进行中…</span>
                    )}
                  </span>
                </span>
              </div>
            );
          })}
        </div>

        {isFailed && (
          <div className="gen-error">
            <b>{failedStage ? `${failedStage.label}失败：` : '生成失败：'}</b>
            {failedStage?.error ?? '未知错误，请返回项目检查后重试。'}
          </div>
        )}

        <div className="gen-foot">
          <div className="gen-note">
            <Icon name="shield" size={15} style={{ marginTop: 1, color: '#8fbcf0', flex: '0 0 auto' }} />
            <span>生成后可以在 3D 布置中调整尺寸和位置，清单与报价会同步更新。</span>
          </div>
          <div className="row">
            {isFailed && onDismiss && (
              <button className="btn btn-outline" onClick={onDismiss}>
                关闭并查看现状
              </button>
            )}
            {isFailed && (
              <button className="btn btn-primary" onClick={onRetry}>
                <Icon name="refresh" size={15} />
                重试生成
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
