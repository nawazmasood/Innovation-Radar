import {useEffect, useState} from 'react';
import {Check, Copy, Download, FileCode2, Loader2} from 'lucide-react';
import type {PythonFileEntry} from '../shared/radar.ts';

export function PythonFilesView() {
  const [files, setFiles] = useState<PythonFileEntry[]>([]);
  const [activeFile, setActiveFile] = useState<string>('app.py');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/python-bundle')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load Python project files.');
        return res.json();
      })
      .then((data: {files: PythonFileEntry[]}) => {
        if (!active) return;
        setFiles(data.files || []);
        if (data.files?.length) setActiveFile(data.files[0].filename);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Load error.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const current = files.find((f) => f.filename === activeFile) || files[0];

  const handleCopy = async (entry: PythonFileEntry) => {
    try {
      await navigator.clipboard.writeText(entry.content);
      setCopiedFile(entry.filename);
      window.setTimeout(() => setCopiedFile(null), 2000);
    } catch {
      // Clipboard blocked in restricted iframe context
    }
  };

  const handleDownload = (entry: PythonFileEntry) => {
    const blob = new Blob([entry.content], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="bg-surface border border-line rounded-lg p-12 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-lapis mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm text-ink-muted">Loading Python deliverables...</p>
      </div>
    );
  }

  if (error || files.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-lg p-8 text-center">
        <p className="text-sm text-red-800">{error || 'No Python files found.'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="bg-surface border border-line rounded-lg p-6">
        <h2 className="font-serif text-xl font-semibold text-ink mb-1.5">
          Python Streamlit Deliverables
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed mb-4 max-w-2xl">
          Download all three complete, executable Python files to run Innovation Radar locally with Streamlit, feedparser, BeautifulSoup, trafilatura, and smtplib — zero databases, zero paid APIs, and zero external AI services.
        </p>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink bg-canvas border border-line rounded-md px-3.5 py-2.5">
          <span>pip install -r requirements.txt &amp;&amp; streamlit run app.py</span>
        </div>
      </section>

      <section className="bg-surface border border-line rounded-lg overflow-hidden">
        <div className="border-b border-line px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-canvas/50">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            {files.map((file) => (
              <button
                key={file.filename}
                type="button"
                role="tab"
                aria-selected={current?.filename === file.filename}
                onClick={() => setActiveFile(file.filename)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  current?.filename === file.filename
                    ? 'bg-lapis text-white'
                    : 'bg-surface border border-line text-ink-muted hover:text-ink'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{file.filename}</span>
              </button>
            ))}
          </div>

          {current && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(current)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-surface text-xs font-medium text-ink hover:bg-subtle transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedFile === current.filename ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleDownload(current)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-lapis text-xs font-medium text-white hover:bg-lapis-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download {current.filename}</span>
              </button>
            </div>
          )}
        </div>

        {current && (
          <>
            <div className="px-5 py-2.5 border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>{current.description}</span>
              <span className="font-mono tabular-nums">
                {(current.sizeBytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <pre className="m-0 p-5 overflow-x-auto max-h-[600px] overflow-y-auto text-xs leading-relaxed font-mono bg-[#faf9f6] text-ink">
              <code>{current.content}</code>
            </pre>
          </>
        )}
      </section>
    </div>
  );
}
