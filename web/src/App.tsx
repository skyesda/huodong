// 应用入口：初始化本地数据 → 路由（HashRouter，纯静态部署安全）
import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './components/Shell';
import { Icon } from './components/Icons';
import { ProjectListPage } from './pages/ProjectListPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { ExportCenterPage } from './pages/ExportCenterPage';
import { PriceTablesPage } from './pages/PriceTablesPage';
import { Orders } from './pages/Orders';
import { SettingsPage } from './pages/SettingsPage';
import { SelfCheckPage } from './pages/SelfCheckPage';

export default function App() {
  const hydrated = useAppStore((s) => s.hydrated);
  const initApp = useAppStore((s) => s.initApp);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  if (!hydrated) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <Icon name="compass" size={34} strokeWidth={1.5} />
        </div>
        <div className="boot-title">布置快案</div>
        <div className="boot-sub">EventDraft · 正在载入本机项目与价格表…</div>
      </div>
    );
  }

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<ProjectListPage />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/new" element={<NewProjectPage />} />
          <Route path="/projects/:id" element={<WorkbenchPage />} />
          <Route path="/projects/:id/export" element={<ExportCenterPage />} />
          <Route path="/price-tables" element={<PriceTablesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/self-check" element={<SelfCheckPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
