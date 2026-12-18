import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Choosing one day in the back office, with the look of the search calendar (Paul, 11 December 2026): a pill with the
 * date in words, arrows for the day before and after, and a month grid with round days, today marked by a dot.
 * Past days stay open: the team looks back at who was there.
 */
const pad = (value: number) => String(value).padStart(2, '0');
const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromKey = (key: string) => new Date(`${key}T12:00:00`);
const shift = (key: string, days: number) => { const date = fromKey(key); date.setDate(date.getDate() + days); return keyOf(date); };

/** `min` / `max` (YYYY-MM-DD, optional) close the days outside the allowed range, for example no transfer in the future. */
export function AdminDayPicker({ value, onChange, label = 'Date', min, max }: { value: string; onChange: (value: string) => void; label?: string; min?: string; max?: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => { const date = fromKey(value); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const box = useRef<HTMLDivElement>(null);
  const today = keyOf(new Date());
  useEffect(() => { const date = fromKey(value); setView(new Date(date.getFullYear(), date.getMonth(), 1)); }, [value]);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);

  const first = (view.getDay() + 6) % 7;
  const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const words = fromKey(value).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const arrow = 'haven-touch-action flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-haven-ink hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30';
  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max);
  const todayAllowed = allowed(today);

  return <div ref={box} className="relative">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-label="Jour précédent" disabled={!allowed(shift(value, -1))} onClick={() => onChange(shift(value, -1))} className={arrow}><ChevronLeft size={16} /></button>
      <button type="button" aria-expanded={open} aria-label={`${label} : ${words}`} onClick={() => setOpen(state => !state)}
        className="inline-flex min-h-10 min-w-0 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-haven-ink first-letter:uppercase hover:border-haven-navy/40">
        <CalendarDays size={15} className="shrink-0 text-haven-red" aria-hidden="true" /><span className="truncate first-letter:uppercase">{words}</span>
      </button>
      <button type="button" aria-label="Jour suivant" disabled={!allowed(shift(value, 1))} onClick={() => onChange(shift(value, 1))} className={arrow}><ChevronRight size={16} /></button>
      {value !== today && todayAllowed && <button type="button" onClick={() => onChange(today)} className="text-sm font-semibold text-haven-navy underline">Aujourd’hui</button>}
    </div>
    {open && <div className="absolute left-0 top-full z-20 mt-2 w-[min(20rem,calc(100vw-3rem))] rounded-3xl border border-gray-100 bg-white p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Mois précédent" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))} className="rounded-full p-2 text-haven-ink hover:bg-gray-100"><ChevronLeft size={18} /></button>
        <p className="font-bold capitalize text-haven-ink">{view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</p>
        <button type="button" aria-label="Mois suivant" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))} className="rounded-full p-2 text-haven-ink hover:bg-gray-100"><ChevronRight size={18} /></button>
      </div>
      <div className="mb-1 grid grid-cols-7 text-center">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((day, index) => <div key={index} className="flex h-5 items-center justify-center text-[11px] font-bold text-haven-stone/60">{day}</div>)}</div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: first }, (_, index) => <div key={`empty-${index}`} className="h-10" />)}
        {Array.from({ length: count }, (_, index) => {
          const key = keyOf(new Date(view.getFullYear(), view.getMonth(), index + 1));
          const chosen = key === value;
          return <div key={key} className="flex h-10 items-center justify-center">
            <button type="button" aria-pressed={chosen} disabled={!allowed(key)} aria-label={fromKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              onClick={() => { onChange(key); setOpen(false); }}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent ${chosen ? 'scale-110 bg-haven-navy text-white shadow-lg' : `text-gray-700 hover:bg-haven-navy/10 ${key === today ? 'border border-haven-navy/20' : ''}`}`}>
              {index + 1}
              {key === today && !chosen && <span aria-hidden="true" className="absolute bottom-1 h-1 w-1 rounded-full bg-haven-navy" />}
            </button>
          </div>;
        })}
      </div>
    </div>}
  </div>;
}
