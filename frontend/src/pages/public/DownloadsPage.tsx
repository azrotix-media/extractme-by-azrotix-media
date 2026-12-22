import React, { useEffect, useState } from 'react';
import { Code2, Github, HardDriveDownload, Server, Smartphone, Terminal } from 'lucide-react';
import { useToast } from '../../components/Toast';

export const DownloadsPage: React.FC = () => {
  const { notify } = useToast();
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const installPwa = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const res = await installPrompt.userChoice;
      if (res.outcome === 'accepted') {
        notify('success', 'ExtractMe installed as PWA');
      }
      setInstallPrompt(null);
    } else {
      notify('info', 'Install via Browser Menu', 'Use your browser address bar "Install App" or "Add to Home Screen".');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Install &amp; Self-Host ExtractMe</h1>
        <p className="text-xs text-[#71717A] dark:text-zinc-400">
          Use ExtractMe as an installable Progressive Web App, run from source, or deploy with Docker.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Smartphone className="h-4 w-4 text-[#166534]" />
            <span>Install as Desktop / Mobile PWA</span>
          </div>
          <p className="text-[#71717A] dark:text-zinc-400">
            Install ExtractMe directly from your browser for offline-capable document extraction with zero server setup.
          </p>
          <button
            onClick={installPwa}
            className="dg-btn inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3.5 py-2 font-medium text-white hover:bg-[#14532D]"
          >
            <HardDriveDownload className="h-3.5 w-3.5" /> Install App (PWA)
          </button>
        </div>

        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Github className="h-4 w-4 text-[#166534]" />
            <span>Source Code &amp; Releases (v0.1.0)</span>
          </div>
          <p className="text-[#71717A] dark:text-zinc-400">
            Inspect the AGPL-3.0 source code, contribute templates, or download verified release archives from GitHub.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://github.com/azrotixmedia/extractme"
              target="_blank"
              rel="noreferrer"
              className="dg-btn inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E7] px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700"
            >
              <Code2 className="h-3.5 w-3.5" /> View Repository
            </a>
            <a
              href="https://github.com/azrotixmedia/extractme/releases"
              target="_blank"
              rel="noreferrer"
              className="dg-btn inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E7] px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700"
            >
              Verified Releases
            </a>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Server className="h-4 w-4 text-[#166534]" />
          <span>Docker Self-Hosting</span>
        </div>
        <pre className="overflow-x-auto rounded bg-[#F8F9FB] p-3 font-mono text-[11px] dark:bg-zinc-950">
{`git clone https://github.com/azrotixmedia/extractme.git
cd extractme
docker compose up --build -d`}
        </pre>
      </div>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Terminal className="h-4 w-4 text-[#166534]" />
          <span>Optional Local AI (Ollama) Setup</span>
        </div>
        <pre className="overflow-x-auto rounded bg-[#F8F9FB] p-3 font-mono text-[11px] dark:bg-zinc-950">
{`ollama pull qwen2.5:1.5b
ollama serve`}
        </pre>
        <p className="text-[#71717A] dark:text-zinc-400">
          Keep Ollama bound to <code className="font-mono">127.0.0.1:11434</code>. Never expose your personal Ollama port to the public internet.
        </p>
      </div>
    </div>
  );
};
