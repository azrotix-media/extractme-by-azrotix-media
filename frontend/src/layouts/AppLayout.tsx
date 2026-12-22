import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  FolderKanban,
  History,
  Key,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Moon,
  Plus,
  Settings,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { ExtractMeLogo } from '../pages/LandingPage';

export const AppLayout: React.FC = () => {
  const { user, workspaces, activeWorkspace, setActiveWorkspace, logout, darkMode, toggleDarkMode, capabilities } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();

  const navItems = [
    { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/new-extraction', label: 'New extraction', icon: Plus },
    { to: '/app/documents', label: 'Documents', icon: FileText },
    { to: '/app/workspaces', label: 'Workspaces', icon: FolderKanban },
    { to: '/app/templates', label: 'Templates', icon: LayoutTemplate },
    { to: '/app/batches', label: 'Batch history', icon: History },
    { to: '/app/review-queue', label: 'Review queue', icon: CheckSquare },
    { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/app/api-access', label: 'API access', icon: Key },
    { to: '/app/settings', label: 'Settings', icon: Settings },
  ];

  if (user?.is_superadmin) {
    navItems.push({ to: '/app/admin', label: 'Admin', icon: ShieldAlert });
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8F9FB] text-[#18181B] dark:bg-zinc-950 dark:text-zinc-100">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`flex flex-col border-r border-[#E4E4E7] bg-white transition-all duration-150 dark:border-zinc-800 dark:bg-zinc-900 ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#E4E4E7] px-3 dark:border-zinc-800">
          <Link to="/app" className="flex items-center gap-2 font-semibold">
            <ExtractMeLogo className="w-6 h-6 shrink-0" />
            {!collapsed && <span className="text-sm tracking-tight">ExtractMe</span>}
          </Link>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded p-1 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <div className="p-2.5">
          <Link
            to="/app/new-extraction"
            className={`flex items-center justify-center gap-2 rounded-md bg-[#166534] py-2 text-xs font-medium text-white hover:bg-[#14532D] ${
              collapsed ? 'px-2' : 'px-3'
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span>New Extraction</span>}
          </Link>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F0FDF4] text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'text-[#71717A] hover:bg-zinc-100 hover:text-[#18181B] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#E4E4E7] p-2.5 dark:border-zinc-800">
          <button
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#71717A] hover:bg-zinc-100 hover:text-[#18181B] dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#E4E4E7] bg-white px-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-3">
            <label className="text-xs text-[#71717A] dark:text-zinc-400">Workspace:</label>
            <select
              value={activeWorkspace?.id || ''}
              onChange={(e) => {
                const ws = workspaces.find((w) => w.id === e.target.value);
                if (ws) setActiveWorkspace(ws);
              }}
              className="rounded-md border border-[#E4E4E7] bg-[#F8F9FB] px-2.5 py-1 text-xs font-medium outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.role})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            {capabilities && (
              <div className="hidden items-center gap-2 text-[11px] sm:flex">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                    capabilities.ocr.tesseract_available
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                  }`}
                >
                  OCR: {capabilities.ocr.tesseract_available ? 'Tesseract Ready' : 'Direct Text Mode'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                    capabilities.ollama.available
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  <Cpu className="h-3 w-3" />
                  Ollama: {capabilities.ollama.available ? capabilities.ollama.model : 'Unavailable (Rule Fallback)'}
                </span>
              </div>
            )}

            <button
              onClick={toggleDarkMode}
              className="rounded-md p-1.5 text-[#71717A] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="text-xs font-medium text-[#18181B] dark:text-zinc-200">
              {user?.full_name}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
