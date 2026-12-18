import { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * A date field (Paul, 18 December 2026): one field showing the date, a small month calendar opening under it on click.
 * No arrows to step day by day. `min` / `max` (YYYY-MM-DD, optional) close the days outside the allowed range.
 */
const pad = (value: number) => String(value).padStart(2, '0');
const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromKey = (key: string) => new Date(`${key}T12:00:00`);
const MONTH_START = (key: string) => { const date = fromKey(key); return new Date(date.getFullYear(), date.getMonth(), 1); };

export function DateField({ label, value, onChange, min, max }: { label: string; value: string; onChange: (value: string) => void; min?: string; max?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => MONTH_START(value));
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const today = keyOf(new Date());
  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max);

  useEffect(() => { if (open) setView(MONTH_START(value)); }, [open, value]);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true);
    // The chosen day (or the first open one) receives the focus, so the keyboard can pick a day right away.
    window.setTimeout(() => (box.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') || box.current?.querySelector<HTMLButtonElement>('[data-day]:not(:disabled)'))?.focus(), 0);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);

  const first = (view.getDay() + 6) % 7;
  const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const shown = value ? fromKey(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Choisir une date';
  const pick = (key: string) => { onChange(key); setOpen(false); trigger.current?.focus(); };

  return <div ref={box} className="relative">
    <span id={`${id}-label`} className="block text-sm font-semibold text-haven-ink">{label}</span>
    <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`} onClick={() => setOpen(state => !state)}
      className={`mt-1 flex h-11 w-full items-center gap-3 rounded-xl border bg-white px-3 text-left text-sm transition-colors ${open ? 'border-haven-navy ring-2 ring-haven-navy/10' : 'border-gray-200 hover:border-haven-navy/40'}`}>
      <CalendarDays size={17} className="shrink-0 text-haven-red" aria-hidden="true" />
      <span id={`${id}-value`} className={`flex-1 ${value ? 'font-semibold text-haven-ink' : 'text-gray-500'}`}>{shown}</span>
    </button>
    {open && <div role="dialog" aria-label={label} className="absolute left-0 top-full z-30 mt-2 w-[min(19rem,calc(100vw-3rem))] rounded-2xl border border-gray-100 bg-white p-3 shadow-2xl">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Mois précédent" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-full text-haven-ink hover:bg-gray-100"><ChevronLeft size={18} /></button>
        <p className="text-sm font-bold capitalize text-haven-ink">{view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</p>
        <button type="button" aria-label="Mois suivant" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-full text-haven-ink hover:bg-gray-100"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 text-center">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((day, index) => <div key={index} className="pb-1 text-[11px] font-bold text-gray-500">{day}</div>)}</div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {Array.from({ length: first }, (_, index) => <div key={`empty-${index}`} />)}
        {Array.from({ length: count }, (_, index) => {
          const key = keyOf(new Date(view.getFullYear(), view.getMonth(), index + 1));
          const chosen = key === value;
          return <button key={key} type="button" data-day aria-pressed={chosen} disabled={!allowed(key)} onClick={() => pick(key)}
            aria-label={fromKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:text-gray-300 ${chosen ? 'bg-haven-navy text-white' : key === today ? 'text-haven-red ring-1 ring-haven-red/40 hover:bg-haven-red/10' : 'text-gray-800 hover:bg-haven-navy/10'}`}>
            {index + 1}
          </button>;
        })}
      </div>
      {allowed(today) && value !== today && <button type="button" onClick={() => pick(today)} className="mt-2 w-full rounded-xl py-2 text-sm font-semibold text-haven-navy hover:bg-haven-navy/5">Aujourd’hui</button>}
    </div>}
  </div>;
}
