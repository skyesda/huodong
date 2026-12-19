// 全局外壳：深墨海军蓝侧边栏 + 内容区 + 全局轻提示/确认框/对话命令栏
import { NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { Icon, type IconName } from './Icons';
import { Toaster } from './Toaster';
import { ConfirmHost } from './ConfirmHost';
import { Appearance } from './Appearance';
import { demoProject } from '../lib/orders';
import { CommandBar } from './CommandBar';

interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
  match: (pathname: string) => boolean;
  count?: number;
}

export function AppShell() {
  const location = useLocation();
  const projects = useAppStore((s) => s.projects);
  // 当前打开的项目（用于全局对话命令栏）
  const match = useMatch('/projects/:id/*');
  const routeId = match?.params.id;
  const activeProject =
    routeId && !location.pathname.endsWith('/export') ? projects.find((p) => p.id === routeId) : undefined;

  const primary: NavEntry[] = [
    {
      to: '/',
      label: '项目列表',
      icon: 'projects',
      match: (p) => p === '/' || p.startsWith('/projects'),
      count: projects.filter((p) => !demoProject(p.id)).length,
    },
    { to: '/new', label: '新建项目', icon: 'plus', match: (p) => p === '/new' },
  ];
  const resources: NavEntry[] = [
    { to: '/orders', label: '订单交付', icon: 'list', match: (p) => p === '/orders' },
    { to: '/price-tables', label: '价格表', icon: 'price', match: (p) => p.startsWith('/price-tables') },
  ];
  const system: NavEntry[] = [
    { to: '/settings', label: '设置', icon: 'settings', match: (p) => p.startsWith('/settings') },
  ];

  const renderNav = (items: NavEntry[]) =>
    items.map((it) => {
      const active = it.match(location.pathname);
      return (
        <NavLink key={it.to} to={it.to} className={`nav-item ${active ? 'active' : ''}`}>
          <span className="nav-ico">
            <Icon name={it.icon} size={17} />
          </span>
          <span>{it.label}</span>
          {it.count !== undefined && <span className="nav-count">{it.count}</span>}
        </NavLink>
      );
    });

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="compass" size={21} strokeWidth={1.6} />
          </div>
          <div className="brand-text">
            <span className="brand-name">布置快案</span>
            <span className="brand-en">活动布置工作台</span>
          </div>
        </div>

        <nav className="nav">
          {renderNav(primary)}

          {renderNav(resources)}
          <div className="nav-spacer" />

          {renderNav(system)}
        </nav>

        <div className="sidebar-foot">
          <Appearance />
          <div className="local-chip">
            <span className="local-dot" />
            保存在此浏览器
          </div>
        </div>
      </aside>

      <div className="main-area">
        <div className={`content-scroll ${activeProject ? 'with-cmd' : ''}`}>
          <Outlet />
        </div>
        {activeProject && new URLSearchParams(location.search).get('tab') !== 'order' && (
          <CommandBar project={activeProject} />
        )}
      </div>
      <Toaster />
      <ConfirmHost />
    </div>
  );
}
