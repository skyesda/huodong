import { useState, useEffect } from 'react';
import { idbCount, storageEstimate } from '../lib/assets';
import { useAppStore } from '../store/useAppStore';
import { Icon } from '../components/Icons';
import { PageHeader } from '../components/ui';

function bytesText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const projects = useAppStore((s) => s.projects);
  const priceTables = useAppStore((s) => s.priceTables);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const reseedDemo = useAppStore((s) => s.reseedDemo);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const addToast = useAppStore((s) => s.addToast);
  const addLog = useAppStore((s) => s.addLog);

  const [clientDefault, setClientDefault] = useState(settings.clientNameDefault);
  const [resetting, setResetting] = useState(false);
  const [idbN, setIdbN] = useState<number | null>(null);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setIdbN(await idbCount());
      } catch {
        setIdbN(null);
      }
      try {
        setEst(await storageEstimate());
      } catch {
        setEst(null);
      }
    })();
  }, [projects.length, priceTables.length]);
  const saveSettings = () => {
    updateSettings({ clientNameDefault: clientDefault.trim() });
    setClientDefault(clientDefault.trim());
    addToast('已保存新项目默认值', 'success');
    addLog('info', 'settings', '修改了默认客户名称');
  };
  const doReseed = async () => {
    const ok = await askConfirm({
      title: '重置演示数据',
      message:
        '将清空当前浏览器内的全部项目、价格表、导出记录、快照与日志，并恢复为系统预置的 1 张示例价格表和 2 个演示项目。此操作不可撤销，是否继续？',
      confirmText: '确认重置',
      tone: 'danger',
    });
    if (!ok) return;
    setResetting(true);
    try {
      await reseedDemo();
    } catch (e) {
      addToast(e instanceof Error ? e.message : '重置失败', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title="设置" sub="配置新项目的默认值，管理本机保存的数据。" />
      <div className="set-grid">
        <div className="card">
          <div className="card-head">
            <div className="card-title">新项目默认值</div>
          </div>
          <div className="card-body">
            <label className="label" htmlFor="client">
              客户或主办方
            </label>
            <input
              id="client"
              className="input"
              placeholder="留空则每次新建时填写"
              value={clientDefault}
              onChange={(e) => setClientDefault(e.target.value)}
            />
            <div className="hint">仅预填新项目，已创建的项目保持原样。</div>
            <button
              className="btn btn-primary"
              style={{ marginTop: 16 }}
              disabled={clientDefault === settings.clientNameDefault}
              onClick={saveSettings}
            >
              <Icon name="save" size={15} />
              保存设置
            </button>
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div className="card-title">本机数据</div>
          </div>
          <div className="card-body">
            <div className="info-list">
              <div className="li">
                <span>项目</span>
                <b>{projects.length} 个</b>
              </div>
              <div className="li">
                <span>价格表</span>
                <b>{priceTables.length} 张</b>
              </div>
              {idbN !== null && (
                <div className="li">
                  <span>图片素材</span>
                  <b>{idbN} 张</b>
                </div>
              )}
              {est && (
                <div className="li">
                  <span>已用空间</span>
                  <b>{bytesText(est.usage)}</b>
                </div>
              )}
            </div>
            <p className="small muted" style={{ marginTop: 14 }}>
              更换设备或清除浏览器数据前，请先下载项目交付包。
            </p>
            {(settings.llm.apiKey || settings.image.apiKey) && (
              <button
                className="btn btn-outline btn-sm"
                onClick={async () => {
                  if (
                    await askConfirm({
                      title: '清除旧版密钥',
                      message: '从此浏览器删除已保存的接口密钥？',
                      confirmText: '清除',
                      tone: 'danger',
                    })
                  )
                    updateSettings({ llm: { apiKey: '' }, image: { apiKey: '' } });
                }}
              >
                清除旧版保存的接口密钥
              </button>
            )}
            <details style={{ marginTop: 18 }}>
              <summary className="small muted" style={{ cursor: 'pointer' }}>
                重置工作区
              </summary>
              <p className="small" style={{ marginBlock: 10 }}>
                清除本机所有项目和价格表修改，恢复初始示例。此操作无法撤销。
              </p>
              <button className="btn btn-danger-ghost btn-sm" disabled={resetting} onClick={() => void doReseed()}>
                重置演示数据
              </button>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}
