import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { toCsv } from '../services/csv';

/**
 * Shared pieces of the back office lists (lot 2 of the specification): number of results, pages of 25,
 * export of exactly what is shown, and filters kept when you open a sheet and come back.
 */

/** A list's filters, kept for the browser tab: they survive opening a sheet, changing section and coming back. */
export function useKeptState<T>(key: string, initial: T): [T, (value: T | ((current: T) => T)) => void] {
  const storageKey = `haven-admin:${key}`;
  const [value, setValue] = useState<T>(() => {
    try { const saved = sessionStorage.getItem(storageKey); if (!saved) return initial; const parsed = JSON.parse(saved); return (initial && typeof initial === 'object' && !Array.isArray(initial) ? { ...initial, ...parsed } : parsed) as T; } catch { return initial; }
  });
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* private mode: the filters simply reset */ } }, [storageKey, value]);
  return [value, setValue];
}

export const PAGE_SIZE = 25;

/** Pages of 25; back to page 1 whenever the filtered list changes size. */
export function usePages<T>(items: T[], size = PAGE_SIZE) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / size));
  useEffect(() => { setPage(0); }, [items.length]);
  const current = Math.min(page, pages - 1);
  const visible = useMemo(() => items.slice(current * size, current * size + size), [items, current, size]);
  return { visible, page: current, pages, setPage };
}

export function ResultCount({ shown, total, noun }: { shown: number; total: number; noun: [string, string] }) {
  const word = shown > 1 ? noun[1] : noun[0];
  return <p className="text-sm text-haven-stone" aria-live="polite">{shown === total ? `${shown} ${word}` : `${shown} ${word} sur ${total}`}</p>;
}

export function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (page: number) => void }) {
  if (pages <= 1) return null;
  const button = 'inline-flex min-h-11 items-center gap-1 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink disabled:opacity-40';
  return <nav aria-label="Pages" className="flex items-center justify-center gap-3 p-4">
    <button type="button" className={button} disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} aria-hidden="true" /><span className="hidden sm:inline">Précédente</span><span className="sr-only sm:hidden">Page précédente</span></button>
    <span className="text-sm text-haven-stone"><span className="hidden sm:inline">Page </span>{page + 1}<span className="hidden sm:inline"> sur </span><span className="sm:hidden"> / </span>{pages}</span>
    <button type="button" className={button} disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><span className="hidden sm:inline">Suivante</span><span className="sr-only sm:hidden">Page suivante</span><ChevronRight size={16} aria-hidden="true" /></button>
  </nav>;
}

/**
 * Export of the filtered list, never more: the button says how many lines and which columns go out.
 * Exports only exist where the administrator's role can already read the data.
 */
export function ExportButton({ filename, header, rows, what, heading }: { filename: string; header: string[]; rows: (string | number | null | undefined)[][]; what: string; heading?: string[] }) {
  const download = () => {
    const blob = new Blob([toCsv(header, rows, heading)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  return <button type="button" disabled={!rows.length} onClick={download} title={`Colonnes : ${header.join(', ')}`}
    className="hidden min-h-11 md:inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-haven-ink hover:bg-gray-50 disabled:opacity-40">
    <Download size={16} aria-hidden="true" />Exporter {rows.length} {what} (CSV)
  </button>;
}
