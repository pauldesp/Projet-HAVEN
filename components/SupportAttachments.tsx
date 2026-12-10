import { openInViewer } from './AdminViewer';
import { useRef, useState } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { prepareImageForStorage } from '../services/images';
import { authenticatedFetch } from '../services/serverApi';
import { ATTACHMENTS_PER_MESSAGE, ATTACHMENT_MAX_BYTES } from '../services/support';

/** Attachments of a support message: photos are reduced in the browser, PDFs sent as they are (700 KB at most). */
export type PendingAttachment = { name: string; dataUrl: string };

async function readAttachment(file: File): Promise<PendingAttachment> {
  if (file.type.startsWith('image/')) return { name: file.name, dataUrl: await prepareImageForStorage(file, 20 * 1024 * 1024) };
  if (file.type !== 'application/pdf') throw new Error('Photo ou PDF seulement.');
  if (file.size > ATTACHMENT_MAX_BYTES) throw new Error('PDF trop lourd (700 Ko au plus).');
  const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = () => reject(new Error('Lecture du fichier impossible.')); reader.readAsDataURL(file); });
  return { name: file.name, dataUrl };
}

export function AttachmentPicker({ value, onChange, disabled }: { value: PendingAttachment[]; onChange: (value: PendingAttachment[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return <div className="space-y-2">
    {value.length > 0 && <ul className="flex flex-wrap gap-2">{value.map((item, index) => <li key={index} className="flex items-center gap-1 rounded-lg bg-gray-100 px-2 py-1 text-xs text-haven-ink">
      <FileText size={12} aria-hidden="true" />{item.name}
      <button type="button" aria-label={`Retirer ${item.name}`} onClick={() => onChange(value.filter((_, other) => other !== index))}><X size={12} /></button>
    </li>)}</ul>}
    {value.length < ATTACHMENTS_PER_MESSAGE && <>
      <input ref={input} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={async event => {
        const files = [...(event.target.files || [])].slice(0, ATTACHMENTS_PER_MESSAGE - value.length);
        event.target.value = '';
        setBusy(true);
        try { onChange([...value, ...await Promise.all(files.map(readAttachment))]); }
        catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Pièce jointe refusée.'); }
        finally { setBusy(false); }
      }} />
      <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-haven-ink disabled:opacity-40">
        <Paperclip size={14} aria-hidden="true" />{busy ? 'Préparation…' : 'Joindre une photo ou un PDF'}
      </button>
    </>}
  </div>;
}

/** Opens an attachment in a new tab, read through the server (never a public link). */
export function AttachmentLinks({ items, path }: { items: { id: string; name: string }[]; path: (id: string) => string }) {
  if (!items.length) return null;
  const open = async (id: string) => {
    try {
      const response = await authenticatedFetch(path(id));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Pièce jointe indisponible.');
      // Decoded here rather than fetched: the security policy does not allow fetching data: addresses.
      const [head, base64] = String(data.dataUrl).split(',');
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      const blob = new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
      const url = URL.createObjectURL(blob);
      openInViewer({ kind: 'FILE', title: 'Pièce jointe', url, mime: blob.type, revoke: true });
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Pièce jointe indisponible.'); }
  };
  return <ul className="mt-2 flex flex-wrap gap-2">{items.map(item => <li key={item.id}>
    <button type="button" onClick={() => void open(item.id)} className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink"><Paperclip size={12} aria-hidden="true" />{item.name}</button>
  </li>)}</ul>;
}
