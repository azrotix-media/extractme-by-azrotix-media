import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  Languages,
  Lock,
  Moon,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sun,
  UploadCloud,
} from 'lucide-react';
import {
  Land,
  PalettePicker,
  PillTabs,
  Segmented,
  type CorbelPalette,
  type CorbelTheme,
} from '../components/ui/corbel-primitives';

type DemoKey = 'invoice' | 'marksheet' | 'resume';
type SectionId = 'product' | 'demo' | 'how' | 'features' | 'privacy';

const DEMO_DATASETS: Record<
  DemoKey,
  {
    label: string;
    filename: string;
    columns: string[];
    rows: Record<string, { val: string; conf: number; method: string; lineIdx: number }>[];
    docLines: string[];
  }
> = {
  invoice: {
    label: 'Invoice Batch',
    filename: 'SYNTHETIC_INV_2026_041.pdf',
    columns: ['Vendor Name', 'Invoice Number', 'Invoice Date', 'Tax Amount', 'Total Amount'],
    rows: [
      {
        'Vendor Name': { val: 'Northwind Industrial Supply', conf: 98, method: 'Direct Rule', lineIdx: 1 },
        'Invoice Number': { val: 'INV-2026-041', conf: 99, method: 'Regex + Label', lineIdx: 2 },
        'Invoice Date': { val: '2026-11-14', conf: 96, method: 'Date Parser', lineIdx: 3 },
        'Tax Amount': { val: '$216.00', conf: 95, method: 'Fuzzy Label', lineIdx: 6 },
        'Total Amount': { val: '$1,416.00', conf: 99, method: 'Direct Rule', lineIdx: 7 },
      },
    ],
    docLines: [
      'TAX INVOICE (SYNTHETIC SAMPLE)',
      'Vendor: Northwind Industrial Supply',
      'Invoice No: INV-2026-041',
      'Invoice Date: Nov 14, 2026',
      'Billed To: Acme Logistics Pvt Ltd',
      'Subtotal: $1,200.00',
      'GST / Tax (18%): $216.00',
      'Total Payable: $1,416.00',
    ],
  },
  marksheet: {
    label: 'Student Marksheets',
    filename: 'SYNTHETIC_MARKSHEET_108.png',
    columns: ['Student Name', 'Registration No', 'Semester', 'Obtained Marks', 'Total Marks', 'Percentage'],
    rows: [
      {
        'Student Name': { val: 'Aarav Sharma', conf: 97, method: 'Direct Rule', lineIdx: 1 },
        'Registration No': { val: 'REG-2024-8812', conf: 99, method: 'Fuzzy Label', lineIdx: 2 },
        Semester: { val: 'Semester VI', conf: 94, method: 'Direct Rule', lineIdx: 3 },
        'Obtained Marks': { val: '438', conf: 98, method: 'Numeric Rule', lineIdx: 5 },
        'Total Marks': { val: '500', conf: 98, method: 'Numeric Rule', lineIdx: 4 },
        Percentage: { val: '87.6%', conf: 100, method: 'Calculated', lineIdx: 6 },
      },
    ],
    docLines: [
      'STATEMENT OF MARKS (SYNTHETIC SAMPLE)',
      'Candidate Name: Aarav Sharma',
      'Enrolment No.: REG-2024-8812',
      'Semester: Semester VI',
      'Maximum Marks: 500',
      'Marks Obtained: 438',
      'Aggregate Percentage: 87.6%',
    ],
  },
  resume: {
    label: 'Candidate Resumes',
    filename: 'SYNTHETIC_RESUME_PRIYA.docx',
    columns: ['Candidate Name', 'Email', 'Phone Number', 'Years Experience', 'Highest Degree'],
    rows: [
      {
        'Candidate Name': { val: 'Priya Nair', conf: 96, method: 'Direct Rule', lineIdx: 0 },
        Email: { val: 'priya.nair@example.org', conf: 99, method: 'Regex', lineIdx: 1 },
        'Phone Number': { val: '+91-98200-11223', conf: 94, method: 'Regex', lineIdx: 2 },
        'Years Experience': { val: '5.5', conf: 88, method: 'Local AI', lineIdx: 3 },
        'Highest Degree': { val: 'M.Tech Computer Science', conf: 92, method: 'Direct Rule', lineIdx: 4 },
      },
    ],
    docLines: [
      'Name: Priya Nair',
      'Email: priya.nair@example.org',
      'Mobile: +91-98200-11223',
      'Total Experience: 5.5 years in backend systems',
      'Education: M.Tech Computer Science',
      'Skills: Python, PostgreSQL, FastAPI, Docker',
    ],
  },
};

export const ExtractMeLogo: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <path d="M4 11V6C4 4.89543 4.89543 4 6 4H11" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M25 4H30C31.1046 4 32 4.89543 32 6V11" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M4 25V30C4 31.1046 4.89543 32 6 32H11" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M25 32H30C31.1046 32 32 31.1046 32 30V25" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M11 12H25M11 18H21M11 24H16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M20 23L24 27L30 20" stroke="var(--cb-primary, #16A34A)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ExtractMeWordmark: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="leading-none">
    <div className={`font-bold tracking-tight ${compact ? 'text-sm' : 'text-base'}`}>
      <span>Extract</span>
      <span style={{ color: 'var(--cb-primary, #16A34A)' }}>Me</span>
    </div>
    {!compact && (
      <div className="cb-faint mt-0.5 text-[9px] font-semibold tracking-[0.16em] uppercase">
        BY AZROTIX MEDIA
      </div>
    )}
  </div>
);

export const LandingPage: React.FC = () => {
  const [theme, setTheme] = useState<CorbelTheme>(() =>
    localStorage.getItem('extractme_cb_theme') === 'dark' ? 'dark' : 'light'
  );
  const [palette, setPalette] = useState<CorbelPalette>(() => {
    const saved = localStorage.getItem('extractme_cb_palette');
    if (saved === 'pastel' || saved === 'ocean' || saved === 'sage' || saved === 'mono') return saved;
    return 'mono';
  });

  useEffect(() => {
    localStorage.setItem('extractme_cb_theme', theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('extractme_cb_palette', palette);
  }, [palette]);

  const toggleTheme = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      const next: CorbelTheme = theme === 'light' ? 'dark' : 'light';
      const docWithVT = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
      if (!docWithVT.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setTheme(next);
        return;
      }
      const x = e ? e.clientX : window.innerWidth / 2;
      const y = e ? e.clientY : window.innerHeight / 2;
      const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const transition = docWithVT.startViewTransition(() => setTheme(next));
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      });
    },
    [theme]
  );

  const [section, setSection] = useState<SectionId>('product');
  const [demoTab, setDemoTab] = useState<DemoKey>('invoice');
  const [selectedField, setSelectedField] = useState<string>('Invoice Number');

  const activeDemo = DEMO_DATASETS[demoTab];
  const currentRow = activeDemo.rows[0];
  const activeCell = currentRow[selectedField] || Object.values(currentRow)[0];

  const handleDemoTabChange = (key: DemoKey) => {
    setDemoTab(key);
    setSelectedField(DEMO_DATASETS[key].columns[0]);
  };

  const scrollToSection = (id: SectionId) => {
    setSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="cb relative min-h-screen overflow-x-clip" data-theme={theme} data-palette={palette}>
      <div className="cb-mesh" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1360px] flex-col px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        {/* Top Floating Corbel Bar */}
        <header className="cb-pane sticky top-4 z-40 mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-rim)]">
              <ExtractMeLogo className="h-5 w-5" />
            </div>
            <ExtractMeWordmark />
          </Link>

          <div className="hidden lg:block">
            <PillTabs<SectionId>
              label="Home sections"
              value={section}
              onSelect={scrollToSection}
              items={[
                { id: 'product', label: 'Product' },
                { id: 'demo', label: 'Live Demo' },
                { id: 'how', label: 'How it Works' },
                { id: 'features', label: 'Capabilities' },
                { id: 'privacy', label: 'Privacy' },
              ]}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="cb-btn h-9 w-9 justify-center rounded-full p-0"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <Link
              to="/workspace"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] transition-transform active:scale-95"
            >
              Open Workspace <ArrowRight size={14} />
            </Link>
          </div>
        </header>

        {/* Hero Section */}
        <main className="grid flex-1 gap-6">
          <Land i={0} className="cb-pane p-6 sm:p-10" label="Introduction">
            <div id="product" className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <div className="cb-well mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold">
                  <ShieldCheck size={13} style={{ color: 'var(--cb-primary)' }} />
                  Free · Open-Source (AGPL-3.0) · Privacy-First
                </div>

                <h1 className="text-[28px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[42px]">
                  Your documents. Structured data. Zero manual entry.
                </h1>

                <p className="cb-muted mt-3 max-w-2xl text-sm leading-relaxed sm:text-base">
                  <strong>Any document. Meaningful data.</strong> Upload folders, ZIP archives, PDFs, or scanned images.
                  ExtractMe automatically discovers fields, runs multi-pass Hindi &amp; English OCR, and builds an editable
                  spreadsheet — 100% locally in your browser or self-hosted server.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    to="/workspace"
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--cb-pill)] px-6 text-xs font-semibold text-[var(--cb-on-pill)] shadow-sm transition-transform active:scale-95 sm:text-sm"
                  >
                    <ScanLine size={16} /> Open Workspace
                    <ArrowRight size={15} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => scrollToSection('demo')}
                    className="cb-btn h-11 rounded-full px-5 text-xs font-semibold sm:text-sm"
                  >
                    Explore Live Demo
                  </button>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <span className="cb-faint text-[11px] font-semibold uppercase tracking-wider">Theme Palette:</span>
                  <PalettePicker value={palette} onChange={setPalette} />
                </div>
              </div>

              {/* 4 Capability Tiles */}
              <div className="grid grid-cols-2 gap-3 lg:col-span-5">
                <div className="cb-tile cb-sky flex flex-col justify-between p-4 sm:p-5">
                  <Lock size={18} className="opacity-75" />
                  <div className="mt-4">
                    <div className="text-sm font-bold">100% Local</div>
                    <div className="mt-0.5 text-[11px] opacity-75">Zero cloud uploads or paid APIs</div>
                  </div>
                </div>
                <div className="cb-tile cb-mint flex flex-col justify-between p-4 sm:p-5">
                  <Sparkles size={18} className="opacity-75" />
                  <div className="mt-4">
                    <div className="text-sm font-bold">Dynamic Discovery</div>
                    <div className="mt-0.5 text-[11px] opacity-75">Detects fields from your actual files</div>
                  </div>
                </div>
                <div className="cb-tile cb-lemon flex flex-col justify-between p-4 sm:p-5">
                  <Languages size={18} className="opacity-75" />
                  <div className="mt-4">
                    <div className="text-sm font-bold">English + हिंदी</div>
                    <div className="mt-0.5 text-[11px] opacity-75">Devanagari &amp; cross-language extraction</div>
                  </div>
                </div>
                <div className="cb-tile cb-coral flex flex-col justify-between p-4 sm:p-5">
                  <FileSpreadsheet size={18} className="opacity-75" />
                  <div className="mt-4">
                    <div className="text-sm font-bold">Verified Export</div>
                    <div className="mt-0.5 text-[11px] opacity-75">XLSX, UTF-8 CSV &amp; JSON reports</div>
                  </div>
                </div>
              </div>
            </div>
          </Land>

          {/* Interactive Product Demo */}
          <Land i={1} className="cb-pane p-6 sm:p-8" label="Interactive demo">
            <div id="demo" className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight">Interactive Product Demo</h2>
                  <span className="cb-well rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                    Synthetic Sample Data
                  </span>
                </div>
                <p className="cb-muted text-xs">
                  Click any extracted cell on the right to inspect its exact source line on the document.
                </p>
              </div>

              <Segmented<DemoKey>
                small
                label="Demo document type"
                items={[
                  { id: 'invoice', label: 'Invoices' },
                  { id: 'marksheet', label: 'Marksheets' },
                  { id: 'resume', label: 'Resumes' },
                ]}
                value={demoTab}
                onChange={handleDemoTabChange}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Document Source View */}
              <div className="rounded-2xl bg-[var(--cb-glass-2)] p-4 lg:col-span-5">
                <div className="mb-2.5 flex items-center justify-between border-b border-[var(--cb-line)] pb-2 text-xs">
                  <span className="flex items-center gap-1.5 font-bold">
                    <FileText size={14} /> {activeDemo.filename}
                  </span>
                  <span className="cb-muted text-[11px]">Source Page 1</span>
                </div>
                <div className="grid gap-1 font-mono text-xs">
                  {activeDemo.docLines.map((line, idx) => {
                    const highlighted = activeCell?.lineIdx === idx;
                    return (
                      <div
                        key={idx}
                        className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                          highlighted
                            ? 'bg-[var(--cb-primary-soft)] font-semibold text-[var(--cb-primary-ink)] ring-1 ring-[var(--cb-primary)]'
                            : 'cb-muted'
                        }`}
                      >
                        <span className="cb-faint mr-2 select-none text-[10px]">{idx + 1}.</span>
                        {line}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Extracted Structured Output */}
              <div className="flex flex-col justify-between rounded-2xl bg-[var(--cb-glass-2)] p-4 lg:col-span-7">
                <div>
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--cb-line)] pb-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold">
                      <FileCheck2 size={14} /> Extracted Record Preview
                    </span>
                    {activeCell && (
                      <span className="cb-well rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                        {activeCell.method} · {activeCell.conf}% confidence
                      </span>
                    )}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeDemo.columns.map((col) => {
                      const cell = currentRow[col];
                      const active = selectedField === col;
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setSelectedField(col)}
                          className={`flex flex-col rounded-xl p-3 text-left transition-all ${
                            active
                              ? 'bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-text)]'
                              : 'bg-[var(--cb-glass)] hover:bg-[var(--cb-glass-3)]'
                          }`}
                        >
                          <span className="cb-muted text-[11px] font-semibold">{col}</span>
                          <span className="mt-1 text-sm font-bold">{cell?.val}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-3">
                  <span className="cb-muted text-xs">Ready to process your own PDFs, scans, or folders?</span>
                  <Link
                    to="/workspace"
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                  >
                    Launch Workspace <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </Land>

          {/* How It Works */}
          <Land i={2} label="How it works" className="grid gap-4 md:grid-cols-3">
            <div id="how" className="cb-pane p-6">
              <div className="cb-well mb-3 grid h-9 w-9 place-items-center rounded-xl">
                <UploadCloud size={17} />
              </div>
              <h3 className="text-sm font-bold">1. Upload Files, Folders, or ZIP</h3>
              <p className="cb-muted mt-1.5 text-xs leading-relaxed">
                Drop mixed PDFs, scanned images, DOCX files, or entire folders. Duplicate files are detected via SHA-256.
              </p>
            </div>
            <div className="cb-pane p-6">
              <div className="cb-well mb-3 grid h-9 w-9 place-items-center rounded-xl">
                <Sparkles size={17} />
              </div>
              <h3 className="text-sm font-bold">2. Discover &amp; Select Fields</h3>
              <p className="cb-muted mt-1.5 text-xs leading-relaxed">
                ExtractMe analyzes key-value pairs, table headers, and Hindi/English labels dynamically — no fixed schema needed.
              </p>
            </div>
            <div className="cb-pane p-6">
              <div className="cb-well mb-3 grid h-9 w-9 place-items-center rounded-xl">
                <CheckCircle2 size={17} />
              </div>
              <h3 className="text-sm font-bold">3. Verify &amp; Export Spreadsheet</h3>
              <p className="cb-muted mt-1.5 text-xs leading-relaxed">
                Inspect source evidence side-by-side in the verification sheet, edit cells inline, and export XLSX, CSV, or JSON.
              </p>
            </div>
          </Land>

          {/* Capabilities & Privacy */}
          <Land i={3} className="cb-pane p-6 sm:p-8" label="Capabilities and privacy">
            <div id="features" className="grid gap-6 lg:grid-cols-2">
              <div>
                <h2 className="text-base font-bold">Built for Real-World Documents</h2>
                <p className="cb-muted mt-1 text-xs leading-relaxed">
                  Includes adaptive image restoration (deskew, CLAHE, shadow removal), multi-pass Tesseract OCR,
                  handwritten line segmentation, and optional local Ollama integration.
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className="cb-well rounded-full px-3 py-1">PDF.js Spatial Layout</span>
                  <span className="cb-well rounded-full px-3 py-1">Tesseract.js (eng + hin)</span>
                  <span className="cb-well rounded-full px-3 py-1">Optional Local Ollama</span>
                  <span className="cb-well rounded-full px-3 py-1">Cross-Language Queries</span>
                </div>
              </div>

              <div id="privacy" className="rounded-2xl bg-[var(--cb-glass-2)] p-5">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Cpu size={16} /> Privacy-First Architecture
                </div>
                <p className="cb-muted mt-1.5 text-xs leading-relaxed">
                  No mandatory accounts, no usage credits, no external AI APIs, and no document retention. Everything runs
                  in your browser RAM or your own Docker host.
                </p>
                <div className="mt-4">
                  <Link
                    to="/workspace"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                  >
                    Start Extracting Now <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </Land>
        </main>

        {/* Footer Watermark */}
        <footer className="cb-muted mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-4 text-[11px]">
          <div className="flex items-center gap-2">
            <Globe size={12} />
            <span>ExtractMe · Any document. Meaningful data.</span>
          </div>
          <div>
            Dev by <strong>Azrotix Media</strong> · Visit{' '}
            <a href="https://azrotixmedia.in" target="_blank" rel="noreferrer" className="underline hover:text-[var(--cb-text)]">
              azrotixmedia.in
            </a>{' '}
            for more details
          </div>
        </footer>
      </div>
    </div>
  );
};
