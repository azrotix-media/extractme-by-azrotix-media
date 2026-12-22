import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Moon,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

type DemoKey = 'invoice' | 'marksheet' | 'resume';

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
    <path d="M4 11V6C4 4.89543 4.89543 4 6 4H11" stroke="#16A34A" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M25 4H30C31.1046 4 32 4.89543 32 6V11" stroke="#16A34A" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M4 25V30C4 31.1046 4.89543 32 6 32H11" stroke="#16A34A" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M11 12H25M11 18H23M11 24H17" stroke="#16A34A" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M21 25L25 29L32 21" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ExtractMeWordmark: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="leading-none">
    <div className={`font-bold tracking-tight ${compact ? 'text-sm' : 'text-base'}`}>
      <span className="text-[#18181B] dark:text-white">Extract</span>
      <span className="text-[#16A34A]">Me</span>
    </div>
    {!compact && (
      <div className="mt-0.5 text-[8px] font-medium tracking-[0.18em] text-[#71717A] uppercase dark:text-zinc-400">
        BY AZROTIX MEDIA
      </div>
    )}
  </div>
);

export const LandingPage: React.FC = () => {
  const { user, darkMode, toggleDarkMode } = useAuth();
  const [demoTab, setDemoTab] = useState<DemoKey>('invoice');
  const [selectedField, setSelectedField] = useState<string>('Invoice Number');

  const activeDemo = DEMO_DATASETS[demoTab];
  const currentRow = activeDemo.rows[0];
  const activeCell = currentRow[selectedField] || Object.values(currentRow)[0];

  const handleTabChange = (key: DemoKey) => {
    setDemoTab(key);
    setSelectedField(DEMO_DATASETS[key].columns[0]);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-[#18181B] dark:bg-zinc-950 dark:text-zinc-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E4E4E7] bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-2.5">
              <ExtractMeLogo className="w-7 h-7" />
              <ExtractMeWordmark />
            </Link>
            <nav className="hidden items-center gap-6 text-sm text-[#71717A] md:flex dark:text-zinc-400">
              <a href="#demo" className="hover:text-[#18181B] dark:hover:text-white">Product</a>
              <a href="#features" className="hover:text-[#18181B] dark:hover:text-white">Features</a>
              <a href="#how-it-works" className="hover:text-[#18181B] dark:hover:text-white">How it works</a>
              <a href="#solutions" className="hover:text-[#18181B] dark:hover:text-white">Solutions</a>
              <a href="/api/docs" target="_blank" rel="noreferrer" className="hover:text-[#18181B] dark:hover:text-white">Documentation</a>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={toggleDarkMode}
              className="rounded-md p-2 text-[#71717A] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Link
                to="/app"
                className="rounded-md bg-[#166534] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[#14532D]"
              >
                Open Server App
              </Link>
            ) : (
              <>
                <Link
                  to="/workspace"
                  className="rounded-md bg-[#166534] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[#14532D]"
                >
                  Open Workspace
                </Link>
                <Link
                  to="/login"
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-[#18181B] hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-[#E4E4E7] bg-white py-16 sm:py-20 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] px-2.5 py-1 text-xs font-medium text-[#166534] dark:border-zinc-800 dark:bg-zinc-900 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Self-Hosted Document Intelligence &amp; Spreadsheet Automation
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#18181B] sm:text-5xl dark:text-white">
              Your documents. Structured data. Zero manual entry.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#71717A] sm:text-lg dark:text-zinc-400">
              Upload documents in bulk, extract exactly the information you need, and turn it into verified, editable spreadsheets. All with privacy-first document intelligence running on your own infrastructure.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/workspace"
                className="inline-flex items-center gap-2 rounded-md bg-[#166534] px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#14532D]"
              >
                Open Browser Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#demo"
                className="inline-flex items-center gap-2 rounded-md border border-[#E4E4E7] bg-white px-5 py-2.5 text-sm font-medium text-[#18181B] hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Explore live demo
              </a>
            </div>
          </div>

          {/* Interactive Product Demonstration */}
          <div id="demo" className="mt-12 rounded-lg border border-[#E4E4E7] bg-[#F8F9FB] shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] bg-white px-4 py-3 rounded-t-lg dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center gap-2">
                {(Object.keys(DEMO_DATASETS) as DemoKey[]).map((key) => (
                  <button
                    key={key}
                    onClick={() => handleTabChange(key)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      demoTab === key
                        ? 'bg-[#166534] text-white'
                        : 'text-[#71717A] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {DEMO_DATASETS[key].label}
                  </button>
                ))}
              </div>
              <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                SYNTHETIC DEMO DATA — Click any cell to inspect source evidence
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left: Spreadsheet Preview */}
              <div className="border-b border-[#E4E4E7] p-4 lg:col-span-7 lg:border-b-0 lg:border-r dark:border-zinc-800">
                <div className="mb-2 flex items-center justify-between text-xs text-[#71717A] dark:text-zinc-400">
                  <span className="font-medium text-[#18181B] dark:text-zinc-200">Editable Output Grid (Main Sheet)</span>
                  <span>1 record · Source verification active</span>
                </div>
                <div className="overflow-x-auto rounded-md border border-[#E4E4E7] bg-white dark:border-zinc-800 dark:bg-zinc-950">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] text-[#71717A] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">#</th>
                        {activeDemo.columns.map((col) => (
                          <th key={col} className="px-3 py-2 font-medium whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="divide-x divide-[#E4E4E7] dark:divide-zinc-800">
                        <td className="px-3 py-2.5 text-[#71717A]">1</td>
                        {activeDemo.columns.map((col) => {
                          const cell = currentRow[col];
                          const isSelected = selectedField === col;
                          return (
                            <td
                              key={col}
                              onClick={() => setSelectedField(col)}
                              className={`cursor-pointer px-3 py-2.5 whitespace-nowrap transition-colors ${
                                isSelected
                                  ? 'bg-[#DCFCE7] font-medium text-[#14532D] ring-1 ring-inset ring-[#166534] dark:bg-emerald-950 dark:text-emerald-200'
                                  : 'hover:bg-zinc-50 dark:hover:bg-zinc-900'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span>{cell.val}</span>
                                <span
                                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                                    cell.conf >= 90 ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                                  }`}
                                  title={`Confidence: ${cell.conf}%`}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>

                {activeCell && (
                  <div className="mt-3 flex flex-wrap items-center gap-4 rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                    <div>
                      <span className="text-[#71717A]">Field:</span>{' '}
                      <span className="font-medium">{selectedField}</span>
                    </div>
                    <div>
                      <span className="text-[#71717A]">Confidence:</span>{' '}
                      <span className="font-medium text-[#16A34A]">{activeCell.conf}%</span>
                    </div>
                    <div>
                      <span className="text-[#71717A]">Method:</span>{' '}
                      <span className="font-mono text-[11px]">{activeCell.method}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Source Document Evidence Viewer */}
              <div className="p-4 lg:col-span-5">
                <div className="mb-2 flex items-center justify-between text-xs text-[#71717A] dark:text-zinc-400">
                  <span className="font-medium text-[#18181B] dark:text-zinc-200">Source Document Evidence</span>
                  <span className="font-mono text-[11px]">{activeDemo.filename}</span>
                </div>
                <div className="rounded-md border border-[#E4E4E7] bg-white p-4 font-mono text-xs leading-6 dark:border-zinc-800 dark:bg-zinc-950">
                  {activeDemo.docLines.map((line, i) => {
                    const highlighted = activeCell?.lineIdx === i;
                    return (
                      <div
                        key={i}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          highlighted
                            ? 'bg-[#DCFCE7] font-semibold text-[#14532D] ring-1 ring-[#166534] dark:bg-emerald-950 dark:text-emerald-200'
                            : 'text-[#71717A] dark:text-zinc-400'
                        }`}
                      >
                        {line}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How ExtractMe Works */}
      <section id="how-it-works" className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight">How ExtractMe works</h2>
            <p className="mt-2 text-sm text-[#71717A] dark:text-zinc-400">
              A deterministic, auditable pipeline from raw files to verified spreadsheets.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: UploadCloud, title: '1. Bulk Upload', desc: 'Drop PDFs, scans, images, DOCX, TXT, or ZIP archives. SHA-256 deduplication and magic-byte checks run automatically.' },
              { icon: SlidersHorizontal, title: '2. Define Schema', desc: 'Use natural language, custom columns, saved templates, or automatic field discovery.' },
              { icon: Layers, title: '3. Hybrid Extraction', desc: 'Direct text parsing, OpenCV + Tesseract OCR, RapidFuzz label matching, and optional local Ollama Qwen2.5.' },
              { icon: FileSpreadsheet, title: '4. Verify & Export', desc: 'Edit cells in an Excel-grade grid, click any value to verify its source page, clean data, and export XLSX.' },
            ].map((step) => (
              <div key={step.title} className="rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <step.icon className="h-5 w-5 text-[#166534] dark:text-emerald-400" />
                <h3 className="mt-3 text-sm font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#71717A] dark:text-zinc-400">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="border-t border-[#E4E4E7] bg-white py-16 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Built for operational accuracy</h2>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              { icon: FileText, title: 'Supported Formats', desc: 'Digital & scanned PDFs, PNG, JPG, TIFF, WEBP, DOCX, TXT, and nested ZIP archives with bomb protection.' },
              { icon: Search, title: 'Source Verification', desc: 'Every extracted cell links back to its source document, page number, raw text snippet, and OCR bounding box.' },
              { icon: Lock, title: '100% Offline & Private', desc: 'Zero external AI or OCR APIs. Runs on CPU or a 4GB RTX 3050 GPU using open-source OCR and local models.' },
              { icon: FileCheck2, title: 'Data Cleaning & Formulas', desc: 'Normalize dates, currencies, phones, and names. Add AST-validated calculated columns with preview and undo.' },
              { icon: Database, title: 'Multi-Record & Multi-Sheet', desc: 'Extract document headers to the Main sheet and table line items to secondary sheets in a single workbook.' },
              { icon: Server, title: 'Developer REST API', desc: 'Versioned FastAPI endpoints with scoped API keys, OpenAPI docs, and SSE progress streaming.' },
            ].map((f) => (
              <div key={f.title} className="rounded-lg border border-[#E4E4E7] bg-[#F8F9FB] p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <f.icon className="h-5 w-5 text-[#166534] dark:text-emerald-400" />
                <h3 className="mt-3 text-sm font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#71717A] dark:text-zinc-400">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Industry Use Cases */}
      <section id="solutions" className="border-t border-[#E4E4E7] py-16 dark:border-zinc-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Industry workflows</h2>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: 'Education & Admissions', desc: 'Convert thousands of student marksheets and admission forms into verified registrar spreadsheets.' },
              { title: 'Finance & Accounting', desc: 'Extract vendor invoices, receipts, GST/VAT totals, and line items with formula-safe XLSX exports.' },
              { title: 'HR & Recruiting', desc: 'Parse candidate resumes into structured talent matrices with email, phone, degree, and experience.' },
              { title: 'Operations & Logistics', desc: 'Standardize purchase orders, certificates, and compliance forms across regional teams.' },
            ].map((u) => (
              <div key={u.title} className="rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-sm font-semibold">{u.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#71717A] dark:text-zinc-400">{u.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Open Source Distribution */}
      <section className="border-t border-[#E4E4E7] bg-white py-16 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">100% Free &amp; Open-Source (AGPL-3.0)</h2>
          <p className="mt-2 text-sm text-[#71717A] dark:text-zinc-400">
            No subscriptions, no usage credits, and no artificial limits. Run directly in your browser or self-host via Docker.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-[#E4E4E7] py-16 dark:border-zinc-800">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Frequently asked questions</h2>
          <div className="mt-6 space-y-4">
            {[
              { q: 'Does ExtractMe send my documents to external AI APIs?', a: 'No. All OCR, rule-based matching, and optional Ollama local LLM inference run strictly on your own infrastructure.' },
              { q: 'What happens if Ollama is not installed or running?', a: 'ExtractMe continues operating seamlessly using direct PDF/DOCX text extraction, Tesseract OCR, RapidFuzz label matching, and regex extraction.' },
              { q: 'Can I verify where an extracted spreadsheet value came from?', a: 'Yes. Clicking any cell in the spreadsheet workspace opens the original document page and displays the raw source text and bounding-box evidence.' },
            ].map((item) => (
              <div key={item.q} className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-sm font-semibold">{item.q}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#71717A] dark:text-zinc-400">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E4E4E7] bg-white py-8 text-xs text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <ExtractMeLogo className="w-5 h-5" />
            <span className="font-medium text-[#18181B] dark:text-zinc-200">ExtractMe</span>
            <span>— Any document. Meaningful data.</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="/api/docs" target="_blank" rel="noreferrer" className="hover:text-[#18181B] dark:hover:text-white">API Docs</a>
            <Link to="/login" className="hover:text-[#18181B] dark:hover:text-white">Sign in</Link>
            <Link to="/register" className="hover:text-[#18181B] dark:hover:text-white">Get started</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
