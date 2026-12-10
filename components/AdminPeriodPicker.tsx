import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Period chooser for the back-office figures: ready-made periods (last 7 days, last month, quarter, 12 months…),
 * a two-month calendar where you click the first then the last day, and arrows to move to the previous or next
 * period of the same length. `to` is exclusive (the day after the last day), as the statistics expect.
 */
export type Period = { from: string; to: string };
const DAY = 86_400_000;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (value: string) => new Date(`${value}T00:00:00Z`);
const addDays = (value: string, days: number) => iso(new Date(utc(value).getTime() + days * DAY));
const today = () => iso(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
const monthStart = (year: number, month: number) => iso(new Date(Date.UTC(year, month, 1)));
const label = (value: string, withYear = true) => utc(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });

export function periodPresets(now = today()): { id: string; label: string; period: Period }[] {
  const d = utc(now), y = d.getUTCFullYear(), m = d.getUTCMonth(), q = Math.floor(m / 3);
  const monday = addDays(now, -((d.getUTCDay() + 6) % 7));
  return [
    { id: 'TODAY', label: 'Aujourd’hui', period: { from: now, to: addDays(now, 1) } },
    { id: 'D7', label: '7 derniers jours', period: { from: addDays(now, -6), to: addDays(now, 1) } },
    { id: 'D30', label: '30 derniers jours', period: { from: addDays(now, -29), to: addDays(now, 1) } },
    { id: 'WEEK', label: 'Cette semaine', period: { from: monday, to: addDays(monday, 7) } },
    { id: 'LAST_WEEK', label: 'Semaine dernière', period: { from: addDays(monday, -7), to: monday } },
    { id: 'MONTH', label: 'Ce mois-ci', period: { from: monthStart(y, m), to: monthStart(y, m + 1) } },
    { id: 'LAST_MONTH', label: 'Mois dernier', period: { from: monthStart(y, m - 1), to: monthStart(y, m) } },
    { id: 'NEXT_MONTH', label: 'Mois prochain', period: { from: monthStart(y, m + 1), to: monthStart(y, m + 2) } },
    { id: 'QUARTER', label: 'Ce trimestre', period: { from: monthStart(y, q * 3), to: monthStart(y, q * 3 + 3) } },
    { id: 'LAST_QUARTER', label: 'Trimestre dernier', period: { from: monthStart(y, q * 3 - 3), to: monthStart(y, q * 3) } },
    { id: 'YEAR', label: 'Cette année', period: { from: `${y}-01-01`, to: `${y + 1}-01-01` } },
    { id: 'LAST_YEAR', label: 'Année dernière', period: { from: `${y - 1}-01-01`, to: `${y}-01-01` } },
    { id: 'M12', label: '12 derniers mois', period: { from: monthStart(y, m - 11), to: monthStart(y, m + 1) } },
  ];
}

/** Same length, just before or after (a calendar month or year moves by a whole month or year). */
export function shiftPeriod(period: Period, direction: 1 | -1): Period {
  const from = utc(period.from), to = utc(period.to);
  const wholeMonths = from.getUTCDate() === 1 && to.getUTCDate() === 1;
  if (wholeMonths) {
    const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
    return { from: monthStart(from.getUTCFullYear(), from.getUTCMonth() + direction * months), to: monthStart(to.getUTCFullYear(), to.getUTCMonth() + direction * months) };
  }
  const days = Math.round((to.getTime() - from.getTime()) / DAY);
  return { from: addDays(period.from, direction * days), to: addDays(period.to, direction * days) };
}

function Month({ year, month, start, end, hover, onPick, onHover }: { year: number; month: number; start: string; end: string; hover: string; onPick: (day: string) => void; onHover: (day: string) => void }) {
  const first = utc(monthStart(year, month));
  const blanks = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const last = end || (start && hover && hover >= start ? hover : start);
  return <div className="w-64">
    <p className="mb-2 text-center text-sm font-bold capitalize text-haven-ink">{first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
    <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-gray-400">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((name, index) => <span key={index}>{name}</span>)}</div>
    <div className="mt-1 grid grid-cols-7 gap-y-1">
      {Array.from({ length: blanks }, (_, index) => <span key={`b${index}`} />)}
      {Array.from({ length: days }, (_, index) => {
        const value = monthStart(year, month).slice(0, 8) + String(index + 1).padStart(2, '0');
        const edge = value === start || value === last;
        const inside = start && last && value > start && value < last;
        return <button key={value} type="button" onClick={() => onPick(value)} onMouseEnter={() => onHover(value)}
          className={`h-8 text-sm ${edge ? 'rounded-lg bg-haven-navy font-bold text-white' : inside ? 'bg-haven-navy/10 text-haven-ink' : 'rounded-lg text-haven-ink hover:bg-gray-100'} ${value === today() && !edge ? 'font-bold text-haven-red' : ''}`}>{index + 1}</button>;
      })}
    </div>
  </div>;
}

export function AdminPeriodPicker({ value, onChange }: { value: Period; onChange: (period: Period) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(value.from);
  const [end, setEnd] = useState(addDays(value.to, -1));
  const [hover, setHover] = useState('');
  const [view, setView] = useState(() => { const d = utc(value.from); return { year: d.getUTCFullYear(), month: d.getUTCMonth() }; });
  const box = useRef<HTMLDivElement>(null);
  const presets = useMemo(() => periodPresets(), []);
  const active = presets.find(item => item.period.from === value.from && item.period.to === value.to);
  useEffect(() => {
    if (!open) return;
    setStart(value.from); setEnd(addDays(value.to, -1)); setHover('');
    const d = utc(addDays(value.to, -1)); setView({ year: d.getUTCFullYear(), month: d.getUTCMonth() - 1 });
    const close = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (day: string) => {
    if (!start || end) { setStart(day); setEnd(''); return; }
    if (day < start) { setStart(day); return; }
    setEnd(day);
  };
  const apply = (period: Period) => { onChange(period); setOpen(false); };
  const first = { year: view.year + Math.floor(view.month / 12), month: ((view.month % 12) + 12) % 12 };
  const second = { year: first.year + (first.month === 11 ? 1 : 0), month: (first.month + 1) % 12 };
  const lastDay = addDays(value.to, -1);
  return <div ref={box} className="relative flex w-full items-center gap-1 sm:w-auto">
    <button type="button" aria-label="Période précédente" onClick={() => onChange(shiftPeriod(value, -1))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-haven-ink hover:bg-gray-50"><ChevronLeft size={18} /></button>
    <button type="button" aria-expanded={open} onClick={() => setOpen(current => !current)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 px-3 py-1.5 text-left text-sm font-semibold text-haven-ink hover:bg-gray-50 sm:flex-none sm:px-4">
      <Calendar size={16} aria-hidden="true" />
      {/* Phone: the preset's name above the dates, never squeezed side by side. */}
      <span className="flex min-w-0 flex-col leading-tight sm:flex-row sm:items-center sm:gap-1">
        {active && <span className="whitespace-nowrap text-xs font-normal text-gray-500 sm:text-sm sm:font-semibold">{active.label}<span className="hidden sm:inline"> ·</span></span>}
        <span className="sm:whitespace-nowrap">{value.from === lastDay ? label(value.from) : `${label(value.from, utc(value.from).getUTCFullYear() !== utc(lastDay).getUTCFullYear())} → ${label(lastDay)}`}</span>
      </span>
    </button>
    <button type="button" aria-label="Période suivante" onClick={() => onChange(shiftPeriod(value, 1))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-haven-ink hover:bg-gray-50"><ChevronRight size={18} /></button>
    {open && <div role="dialog" aria-label="Choisir la période" className="absolute right-0 top-full z-50 mt-2 flex max-w-[95vw] flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-2xl md:flex-row">
      <ul className="flex shrink-0 flex-wrap gap-1 md:w-44 md:flex-col">
        {presets.map(item => <li key={item.id}><button type="button" onClick={() => apply(item.period)}
          className={`w-full rounded-lg px-3 py-1.5 text-left text-sm ${active?.id === item.id ? 'bg-haven-navy font-semibold text-white' : 'text-haven-ink hover:bg-gray-100'}`}>{item.label}</button></li>)}
      </ul>
      <div className="space-y-3">
        <div className="flex items-start gap-2">
          <button type="button" aria-label="Mois précédents" onClick={() => setView(current => ({ year: current.year, month: current.month - 1 }))} className="rounded-lg p-1.5 hover:bg-gray-100"><ChevronLeft size={16} /></button>
          <div className="flex flex-col gap-4 sm:flex-row">
            <Month {...first} start={start} end={end} hover={hover} onPick={pick} onHover={setHover} />
            <div className="hidden sm:block"><Month {...second} start={start} end={end} hover={hover} onPick={pick} onHover={setHover} /></div>
          </div>
          <button type="button" aria-label="Mois suivants" onClick={() => setView(current => ({ year: current.year, month: current.month + 1 }))} className="rounded-lg p-1.5 hover:bg-gray-100"><ChevronRight size={16} /></button>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 pt-3">
          <p className="text-xs text-gray-500">{!start ? 'Cliquez le premier jour.' : !end ? `Du ${label(start)} : cliquez le dernier jour.` : `Du ${label(start)} au ${label(end)}`}</p>
          <button type="button" disabled={!start || !end} onClick={() => apply({ from: start, to: addDays(end, 1) })} className="min-h-10 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">Appliquer</button>
        </div>
      </div>
    </div>}
  </div>;
}
