import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Printer, X } from 'lucide-react';

/**
 * One pop-up for everything the back office used to open in a new window: a Haven page (listing, listing editor,
 * legal document), a generated document (contract, inventory, invoice) or a file (photo, PDF, attachment).
 * The administrator stays on the dashboard; « Ouvrir dans un onglet ↗ » remains available when really needed.
 */
export type ViewerContent =
  | { kind: 'PAGE'; title: string; path: string }
  | { kind: 'HTML'; title: string; html: string }
  | { kind: 'FILE'; title: string; url: string; mime?: string; revoke?: boolean };

type Listener = (content: ViewerContent | null) => void;
const listeners = new Set<Listener>();

/** True when the back-office viewer is on screen to receive content (elsewhere, callers fall back to a new tab). */
export const viewerAvailable = () => listeners.size > 0;

/** Opens the viewer from anywhere in the back office (the host is mounted once in the dashboard). */
export function openInViewer(content: ViewerContent) { listeners.forEach(listener => listener(content)); }

/** Title of a generated HTML document, for the viewer's header. */
export const htmlTitle = (html: string, fallback = 'Document') => html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || fallback;

export function AdminViewerHost() {
  const [content, setContent] = useState<ViewerContent | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => { const listener: Listener = next => setContent(next); listeners.add(listener); return () => { listeners.delete(listener); }; }, []);
  useEffect(() => {
    if (!content) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setContent(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [content]);
  // Files made for the viewer (blob: links) are released when it closes.
  useEffect(() => () => { if (content?.kind === 'FILE' && content.revoke) URL.revokeObjectURL(content.url); }, [content]);
  if (!content) return null;
  const tabUrl = content.kind === 'PAGE' ? `/#${content.path}` : content.kind === 'FILE' ? content.url : null;
  const isImage = content.kind === 'FILE' && (content.mime?.startsWith('image/') || /^data:image\//.test(content.url) || /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(content.url));
  return createPortal(<div className="fixed inset-0 z-[150] flex items-stretch justify-center bg-haven-navy/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={() => setContent(null)}>
    <section role="dialog" aria-modal="true" aria-label={content.title} onClick={event => event.stopPropagation()} className="haven-dialog-panel flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[90dvh] sm:rounded-3xl">
      <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 sm:px-6">
        <h2 className="min-w-0 truncate font-semibold text-haven-ink">{content.title}</h2>
        <div className="flex shrink-0 items-center gap-1">
          {content.kind === 'HTML' && <button type="button" onClick={() => frame.current?.contentWindow?.print()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-haven-ink hover:bg-gray-100"><Printer size={15} aria-hidden="true" />Imprimer</button>}
          {tabUrl && <a href={tabUrl} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-gray-500 hover:bg-gray-100">Ouvrir dans un onglet<ExternalLink size={14} aria-label="(nouvel onglet)" /></a>}
          <button type="button" aria-label="Fermer" onClick={() => setContent(null)} className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={20} /></button>
        </div>
      </header>
      <div className="min-h-0 flex-1 bg-gray-50">
        {content.kind === 'PAGE' && <iframe ref={frame} title={content.title} src={`/#${content.path}`} className="h-full w-full border-0 bg-white" />}
        {content.kind === 'HTML' && <iframe ref={frame} title={content.title} srcDoc={content.html} className="h-full w-full border-0 bg-white" />}
        {content.kind === 'FILE' && (isImage
          ? <div className="flex h-full items-center justify-center p-4"><img src={content.url} alt="" className="max-h-full max-w-full rounded-xl object-contain shadow" /></div>
          : <iframe ref={frame} title={content.title} src={content.url} className="h-full w-full border-0 bg-white" />)}
      </div>
    </section>
  </div>, document.body);
}

/** Small ↗ marker for the few links that still open a new tab (Stripe, public pages). */
export function NewTabMark() { return <ExternalLink size={12} className="shrink-0 opacity-70" aria-label="(s’ouvre dans un nouvel onglet)" />; }
