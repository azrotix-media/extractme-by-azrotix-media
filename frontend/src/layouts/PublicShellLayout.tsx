import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Command,
  Cpu,
  Download,
  Eraser,
  FileSpreadsheet,
  FileText,
  Github,
  HardDriveDownload,
  HelpCircle,
  Info,
  Keyboard,
  LayoutTemplate,
  Menu,
  Moon,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useBrowserSession } from '../context/BrowserSessionContext';
import { Dialog } from '../components/Dialog';
import { DocGridLogo } from '../pages/LandingPage';

export const PublicShellLayout: React.FC = () => {
  const { darkMode, toggleDarkMode } = useAuth();
  const { docs, rows, clearAllData, capabilities, uiLang, setUiLang, t } = useBrowserSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { to: '/', label: t.navWorkspace, icon: Sparkles, end: true },
    { to: '/spreadsheet', label: t.navSpreadsheet, icon: FileSpreadsheet, badge: rows.length || undefined },
    { to: '/documents', label: t.navDocuments, icon: FileText, badge: docs.length || undefined },
    { to: '/templates', label: t.navTemplates, icon: LayoutTemplate },
    { to: '/exports', label: t.navExports, icon: Download },
    { to: '/models', label: t.navModels, icon: Cpu },
    { to: '/downloads', label: t.navDownloads, icon: HardDriveDownload },
    { to: '/about', label: t.navAbout, icon: Info },
  ];

  // Global keyboard shortcuts: Ctrl+K for command menu, ? for shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredCmds = navItems.filter((n) => n.label.toLowerCase().includes(cmdQuery.toLowerCase()));

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8F9FB] text-[#18181B] dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-[#E4E4E7] bg-white transition-all duration-200 dark:border-zinc-800 dark:bg-zinc-900 ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        <div className="flex h-13 items-center justify-between border-b border-[#E4E4E7] px-3 py-2.5 dark:border-zinc-800">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <DocGridLogo className="w-6 h-6 shrink-0" />
            {!collapsed && <span className="text-sm">DocGrid</span>}
          </Link>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="dg-btn rounded p-1 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2.5" aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `dg-btn flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium ${
                  isActive
                    ? 'bg-[#F0FDF4] text-[#166534] dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'text-[#71717A] hover:bg-zinc-100 hover:text-[#18181B] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`
              }
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <item.icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.badge !== undefined && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#18181B] dark:bg-zinc-800 dark:text-zinc-200">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#E4E4E7] p-2.5 space-y-1 dark:border-zinc-800">
          <Link
            to="/app"
            className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#71717A] hover:bg-zinc-100 hover:text-[#18181B] dark:text-zinc-400 dark:hover:bg-zinc-800"
            title="Optional Self-Hosted Server Mode"
          >
            <Server className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Self-Hosted Server</span>}
          </Link>
          <a
            href="https://github.com/docgrid/docgrid"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#71717A] hover:bg-zinc-100 hover:text-[#18181B] dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <Github className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">GitHub (AGPL-3.0)</span>}
          </a>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Compact Top Header */}
        <header className="flex h-13 shrink-0 items-center justify-between border-b border-[#E4E4E7] bg-white px-3 sm:px-5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-[#71717A] hover:bg-zinc-100 md:hidden dark:hover:bg-zinc-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link to="/" className="flex items-center gap-2 font-semibold md:hidden">
              <DocGridLogo className="w-5 h-5" />
              <span className="text-sm">DocGrid</span>
            </Link>

            <button
              onClick={() => {
                setCmdQuery('');
                setCmdOpen(true);
              }}
              className="hidden sm:inline-flex items-center gap-2 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] px-2.5 py-1 text-xs text-[#71717A] hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-950"
            >
              <Command className="h-3.5 w-3.5" />
              <span>Jump to...</span>
              <kbd className="rounded border border-[#E4E4E7] bg-white px-1 text-[10px] dark:border-zinc-700 dark:bg-zinc-900">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={uiLang}
              onChange={(e) => setUiLang(e.target.value as any)}
              aria-label="Interface Language"
              className="rounded-md border border-[#E4E4E7] bg-white px-2 py-1 text-[11px] font-medium dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="auto">Auto (EN/HI)</option>
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
            </select>

            <button
              onClick={() => setGuideOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1 font-medium text-[#18181B] hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Info className="h-3.5 w-3.5 text-[#166534]" />
              <span>How it works</span>
            </button>

            <button
              onClick={() => setPrivacyOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-[#166534] hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Local RAM Only</span>
            </button>

            <span
              className="hidden lg:inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2 py-1 text-[11px] text-[#71717A] dark:border-zinc-700"
              title="Local Ollama daemon status"
            >
              Ollama: {capabilities?.ollamaAvailable ? 'Connected' : 'Offline'}
            </span>

            <button
              onClick={() => setShortcutsOpen(true)}
              className="hidden sm:inline-flex rounded-md p-1.5 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              onClick={() => setClearConfirmOpen(true)}
              disabled={docs.length === 0 && rows.length === 0}
              className="dg-btn inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-[#DC2626] hover:bg-red-100 disabled:opacity-40 dark:border-red-900 dark:bg-red-950/40"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear Data</span>
            </button>

            <button
              onClick={toggleDarkMode}
              className="dg-btn rounded-md p-1.5 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Page Content with smooth entrance */}
        <main key={location.pathname} className="dg-page-enter flex-1 overflow-y-auto p-3 sm:p-5 pb-20 md:pb-5">
          <Outlet />
          <footer className="mt-10 border-t border-[#E4E4E7] pt-3 pb-2 text-center text-[11px] text-[#71717A] dark:border-zinc-800 dark:text-zinc-500">
            <span>Dev by </span>
            <a
              href="https://azrotixmedia.in"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#166534] hover:underline dark:text-emerald-400"
            >
              Azrotix Media
            </a>
            <span> · Visit </span>
            <a
              href="https://azrotixmedia.in"
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              azrotixmedia.in
            </a>
            <span> for more details</span>
          </footer>
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile navigation"
          className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#E4E4E7] bg-white py-1.5 md:hidden dark:border-zinc-800 dark:bg-zinc-900"
        >
          {navItems.slice(0, 5).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium ${
                  isActive ? 'text-[#166534] dark:text-emerald-400' : 'text-[#71717A]'
                }`
              }
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label.split(' ')[0]}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Mobile Bottom-Sheet Drawer */}
      <Dialog open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} title="Navigation">
        <div className="space-y-1">
          {navItems.map((item) => (
            <button
              key={item.to}
              onClick={() => {
                navigate(item.to);
                setMobileMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <span className="flex items-center gap-2.5">
                <item.icon className="h-4 w-4 text-[#166534] dark:text-emerald-400" />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">{item.badge}</span>
              )}
            </button>
          ))}
        </div>
      </Dialog>

      {/* Command Menu Dialog (Ctrl+K) */}
      <Dialog open={cmdOpen} onClose={() => setCmdOpen(false)} title="Command Menu" maxWidth="max-w-md">
        <input
          autoFocus
          value={cmdQuery}
          onChange={(e) => setCmdQuery(e.target.value)}
          placeholder="Type a page or action..."
          className="w-full rounded-md border border-[#E4E4E7] bg-[#F8F9FB] px-3 py-2 text-xs outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
        />
        <div className="mt-3 space-y-1">
          {filteredCmds.map((item) => (
            <button
              key={item.to}
              onClick={() => {
                navigate(item.to);
                setCmdOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs hover:bg-[#F0FDF4] hover:text-[#166534] dark:hover:bg-emerald-950/40"
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </Dialog>

      {/* Quick-Start Guide Dialog */}
      <Dialog open={guideOpen} onClose={() => setGuideOpen(false)} title="How DocGrid Works" description="Zero-upload local document intelligence in 3 steps.">
        <div className="space-y-3 text-xs">
          <div className="rounded-lg border border-[#E4E4E7] bg-[#F8F9FB] p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="font-semibold text-[#166534] dark:text-emerald-400">1. Upload Any Folder, ZIP, or Batch</div>
            <p className="mt-1 text-[#71717A]">Drop PDFs, scanned images, DOCX, or TXT files. DocGrid assesses blur, shadows, and resolution automatically.</p>
          </div>
          <div className="rounded-lg border border-[#E4E4E7] bg-[#F8F9FB] p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="font-semibold text-[#166534] dark:text-emerald-400">2. Select Discovered Fields</div>
            <p className="mt-1 text-[#71717A]">DocGrid discovers available fields dynamically, normalizes equivalent labels, and lets you rename, merge, or add custom columns.</p>
          </div>
          <div className="rounded-lg border border-[#E4E4E7] bg-[#F8F9FB] p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="font-semibold text-[#166534] dark:text-emerald-400">3. Verify &amp; Export XLSX / CSV / JSON</div>
            <p className="mt-1 text-[#71717A]">Inspect side-by-side original &amp; restored evidence in the Spreadsheet workspace and export locally.</p>
          </div>
        </div>
      </Dialog>

      {/* Privacy Info Dialog */}
      <Dialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} title="Privacy & Local Processing">
        <div className="space-y-2.5 leading-relaxed text-[#71717A] dark:text-zinc-300">
          <p>
            <strong className="text-[#18181B] dark:text-white">Browser-Only Execution:</strong> PDF parsing (PDF.js), OCR (Tesseract.js), DOCX parsing (Mammoth), and XLSX generation (SheetJS) run locally inside your browser tab.
          </p>
          <p>
            <strong className="text-[#18181B] dark:text-white">Zero Telemetry &amp; Zero Uploads:</strong> No documents or extracted values are sent to external servers. Closing the tab or clicking <em>Clear Data</em> wipes everything from RAM.
          </p>
          <p>
            <strong className="text-[#18181B] dark:text-white">Optional Local Ollama:</strong> If enabled, requests go directly to your local <code className="font-mono">127.0.0.1:11434</code> endpoint.
          </p>
        </div>
      </Dialog>

      {/* Keyboard Shortcuts Dialog */}
      <Dialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard Shortcuts" maxWidth="max-w-sm">
        <div className="space-y-2 text-xs">
          <div className="flex justify-between py-1 border-b border-[#E4E4E7] dark:border-zinc-800">
            <span className="flex items-center gap-1.5"><Keyboard className="h-3.5 w-3.5" /> Command Menu</span>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]">Ctrl + K</kbd>
          </div>
          <div className="flex justify-between py-1 border-b border-[#E4E4E7] dark:border-zinc-800">
            <span>Show Shortcuts</span>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]">?</kbd>
          </div>
          <div className="flex justify-between py-1">
            <span>Close Dialog</span>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]">Esc</kbd>
          </div>
        </div>
      </Dialog>

      {/* Clear All Data Confirmation Dialog */}
      <Dialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="Clear All Session Data?"
        description="This will immediately remove all uploaded documents and extracted spreadsheet rows from browser memory."
        maxWidth="max-w-sm"
        footer={
          <>
            <button
              onClick={() => setClearConfirmOpen(false)}
              className="rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs font-medium dark:border-zinc-700"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                clearAllData();
                setClearConfirmOpen(false);
              }}
              className="rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
            >
              Clear All Data
            </button>
          </>
        }
      >
        <p className="text-[#71717A] dark:text-zinc-400">
          Currently holding <strong>{docs.length}</strong> document(s) and <strong>{rows.length}</strong> extracted row(s) in RAM.
        </p>
      </Dialog>
    </div>
  );
};
