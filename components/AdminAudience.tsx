import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { Listing } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { FUNNEL_LABELS, FUNNEL_STEPS, PAGE_LABELS, sumDays, topEntries, type AnalyticsDay } from '../services/analytics';
import { addDays, type CityDemand, type Period } from '../services/statsOverview';
import { ExportButton } from './AdminListKit';

type Paid = { date: string; amount: number; commission: number; isTest: boolean };
type Payload = { from: string; to: string; current: AnalyticsDay[]; paid: Paid[] };

// Single-series marks use Haven navy; the three device categories use a validated categorical trio.
const NAVY = '#0B245B';
const DEVICE_COLORS: Record<string, string> = { mobile: '#2a78d6', desktop: '#eb6834', tablet: '#1baf7a' };
const DEVICE_LABELS: Record<string, string> = { mobile: 'Téléphone', desktop: 'Ordinateur', tablet: 'Tablette' };
const SOURCE_LABELS: Record<string, string> = { direct: 'Accès direct', google: 'Google', bing: 'Bing', instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', x: 'X (Twitter)', tiktok: 'TikTok', whatsapp: 'WhatsApp' };

const number = (value: number) => value.toLocaleString('fr-FR');
const percent = (value: number) => `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const dayLabel = (date: string, long = false) => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
const datesBetween = (from: string, to: string) => {
  const list: string[] = [];
  for (let day = new Date(`${from}T12:00:00Z`); day.toISOString().slice(0, 10) <= to; day.setUTCDate(day.getUTCDate() + 1)) list.push(day.toISOString().slice(0, 10));
  return list;
};
/** Round axis maximum and 4 clean ticks. */
const niceScale = (max: number) => {
  if (max <= 4) return { top: 4, ticks: [0, 1, 2, 3, 4] };
  const rough = max / 4, power = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= rough)!;
  return { top: step * 4, ticks: [0, step, step * 2, step * 3, step * 4] };
};

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Card({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-3xl border border-gray-100 bg-white p-5 shadow-card sm:p-6 ${className}`}>
    <h3 className="font-bold text-haven-ink">{title}</h3>
    {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
    <div className="mt-4">{children}</div>
  </section>;
}

/** A key figure, without any comparison with an earlier period (excluded by Paul). */
function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="min-w-0 rounded-3xl border border-gray-100 bg-white p-4 shadow-card sm:p-5">
    <p className="text-sm text-gray-500">{label}</p>
    <p className="mt-2 font-heading text-3xl font-normal tracking-tight text-haven-ink sm:text-4xl">{value}</p>
    {hint && <p className="mt-2 text-xs text-gray-400">{hint}</p>}
  </div>;
}

type VisitPoint = { key: string; date: string; hour: number | null; visits: number; pages: number | null; paid: number | null };
const hourText = (hour: number) => `${hour} h – ${hour + 1} h`;

/**
 * Visits over the period (Paul, 10 Dec: zoom and hour detail). Daily totals or, from the hours kept for each day (Paris
 * time), one point per hour. Drag across the chart to zoom on some days; a click on a day opens it hour by hour;
 * « Tout afficher » goes back. Keyboard: arrows move, Entrée zooms on the day, Échap goes back.
 */
function VisitsChart({ dates, byDate, paidByDate }: { dates: string[]; byDate: Map<string, AnalyticsDay>; paidByDate: Map<string, number> }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [unit, setUnit] = useState<'DAY' | 'HOUR'>(dates.length <= 3 ? 'HOUR' : 'DAY');
  const all = useMemo<VisitPoint[]>(() => unit === 'DAY'
    ? dates.map(date => ({ key: date, date, hour: null, visits: byDate.get(date)?.sessions || 0, pages: byDate.get(date)?.pageviews || 0, paid: paidByDate.get(date) || 0 }))
    : dates.flatMap(date => Array.from({ length: 24 }, (_, hour) => ({ key: `${date}-${hour}`, date, hour, visits: Number(byDate.get(date)?.hours?.[String(hour)]) || 0, pages: null, paid: null }))), [unit, dates, byDate, paidByDate]);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDragState] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number } | null>(null); // read by pointer events between two renders
  const setDrag = (value: { from: number; to: number } | null) => { dragRef.current = value; setDragState(value); };
  useEffect(() => { setRange(null); setHover(null); }, [dates]);
  const [start, end] = range || [0, all.length - 1];
  const points = all.slice(start, end + 1);
  const height = 240, left = 40, right = 12, top = 12, bottom = 30;
  const { top: max, ticks } = niceScale(Math.max(...points.map(point => point.visits), 1));
  const x = (index: number) => left + (points.length < 2 ? (width - left - right) / 2 : index * (width - left - right) / (points.length - 1));
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.visits).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const indexAt = (clientX: number, element: SVGSVGElement) => {
    const rect = element.getBoundingClientRect();
    return Math.max(0, Math.min(points.length - 1, Math.round((clientX - rect.left - left) / Math.max(1, rect.width - left - right) * (points.length - 1))));
  };
  // Zoom on a span of the visible points; one day or less is shown hour by hour.
  const zoomTo = (a: number, b: number) => {
    const from = start + Math.min(a, b), to = start + Math.max(a, b);
    if (unit === 'DAY' && to - from < 2) { setUnit('HOUR'); setRange([from * 24, to * 24 + 23]); }
    else setRange([from, to]);
    setHover(null);
  };
  const switchUnit = (next: 'DAY' | 'HOUR') => {
    if (next === unit) return;
    setRange(range ? (next === 'HOUR' ? [range[0] * 24, range[1] * 24 + 23] : [Math.floor(range[0] / 24), Math.floor(range[1] / 24)]) : null);
    setUnit(next); setHover(null);
  };
  const reset = () => { setRange(null); setHover(null); if (dates.length > 3) setUnit('DAY'); };
  // Axis labels: days, or hours when a short span is shown (midnight marked by the day's name).
  const span = points.length;
  const every = Math.ceil(span / Math.max(2, Math.floor((width - left) / 64)));
  const axisLabel = (point: VisitPoint, index: number) => {
    if (point.hour === null) return index % every === 0 ? dayLabel(point.date) : null;
    if (span <= 72) { const step = span <= 24 ? (width < 500 ? 4 : 2) : span <= 48 ? 6 : 12; return point.hour % step === 0 ? (point.hour === 0 ? dayLabel(point.date) : `${point.hour} h`) : null; }
    const dayEvery = Math.ceil((span / 24) / Math.max(2, Math.floor((width - left) / 64)));
    return point.hour === 0 && dates.indexOf(point.date) % dayEvery === 0 ? dayLabel(point.date) : null;
  };
  const shown = hover === null ? null : points[hover];
  const total = points.reduce((sum, point) => sum + point.visits, 0);
  const busiest = points.reduce<VisitPoint | null>((best, point) => !best || point.visits > best.visits ? point : best, null);
  const first = points[0], last = points[points.length - 1];
  const scope = !range ? 'Toute la période' : unit === 'HOUR' && first.date === last.date ? `${dayLabel(first.date, true)}, heure par heure` : `Du ${dayLabel(first.date)} au ${dayLabel(last.date)}${unit === 'HOUR' ? ', heure par heure' : ''}`;
  return <div ref={box} className="relative">
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <div className="flex rounded-full border border-gray-200 bg-white p-1" role="group" aria-label="Précision">
        {([['DAY', 'Par jour'], ['HOUR', 'Par heure']] as const).map(([id, text]) => <button key={id} type="button" aria-pressed={unit === id} onClick={() => switchUnit(id)}
          className={`min-h-9 rounded-full px-3 font-semibold ${unit === id ? 'bg-haven-navy text-white' : 'text-gray-600 hover:text-haven-ink'}`}>{text}</button>)}
      </div>
      <span className="font-semibold text-haven-ink first-letter:uppercase">{scope}</span>
      <span className="text-gray-500">· {number(total)} visite{total > 1 ? 's' : ''}{busiest && busiest.visits > 0 ? ` · pic : ${busiest.hour === null ? dayLabel(busiest.date) : `${dayLabel(busiest.date)}, ${hourText(busiest.hour)}`} (${number(busiest.visits)})` : ''}</span>
      {range && <button type="button" onClick={reset} className="ml-auto min-h-9 rounded-full border border-gray-200 px-3 font-semibold text-haven-ink hover:bg-gray-50">Tout afficher</button>}
    </div>
    <svg width={width} height={height} role="img" aria-label={`Visites ${unit === 'DAY' ? 'par jour' : 'par heure'}. Glissez pour zoomer, cliquez un jour pour le voir heure par heure.`}
      className="block cursor-crosshair touch-pan-y select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-haven-navy/40 rounded-lg" tabIndex={0}
      onPointerDown={event => { const index = indexAt(event.clientX, event.currentTarget); try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already released */ } setDrag({ from: index, to: index }); }}
      onPointerMove={event => { const index = indexAt(event.clientX, event.currentTarget); setHover(index); if (dragRef.current) setDrag({ ...dragRef.current, to: index }); }}
      onPointerUp={() => { const current = dragRef.current; if (!current) return; if (Math.abs(current.to - current.from) >= 1) zoomTo(current.from, current.to); else if (unit === 'DAY') zoomTo(current.from, current.from); setDrag(null); }}
      onPointerLeave={() => { if (!dragRef.current) setHover(null); }} onBlur={() => setHover(null)}
      onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); setHover(previous => Math.max(0, Math.min(points.length - 1, (previous ?? points.length - 1) + (event.key === 'ArrowRight' ? 1 : -1)))); }
        if (event.key === 'Enter' && hover !== null && unit === 'DAY') { event.preventDefault(); zoomTo(hover, hover); }
        if (event.key === 'Escape' && range) { event.preventDefault(); reset(); }
      }}>
      {ticks.map(tick => <g key={tick}>
        <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="#EEF0F3" strokeWidth={1} />
        <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill="#6B7280">{number(tick)}</text>
      </g>)}
      {unit === 'HOUR' && span <= 72 && points.map((point, index) => point.hour === 0 && index > 0 && <line key={`day-${point.key}`} x1={x(index)} x2={x(index)} y1={top} y2={y(0)} stroke="#D1D5DB" strokeWidth={1} />)}
      {points.map((point, index) => { const text = axisLabel(point, index); return text && <text key={point.key} x={x(index)} y={height - 9} textAnchor={index === 0 ? 'start' : 'middle'} fontSize="11" fill="#6B7280">{text}</text>; })}
      {drag && drag.to !== drag.from && <rect x={x(Math.min(drag.from, drag.to))} y={top} width={Math.abs(x(drag.to) - x(drag.from))} height={y(0) - top} fill={NAVY} fillOpacity={0.08} stroke={NAVY} strokeOpacity={0.3} />}
      {/* Hours: one column per hour (visits are few and scattered); days: a line over a light wash. */}
      {unit === 'HOUR' ? (() => {
        const slot = (width - left - right) / Math.max(1, points.length), bar = Math.max(1, Math.min(24, slot - 2));
        return points.map((point, index) => point.visits > 0 && <path key={point.key} fill={NAVY} fillOpacity={hover === null || hover === index ? 1 : 0.55}
          d={`M${x(index) - bar / 2},${y(0)} V${y(point.visits) + Math.min(4, bar / 2)} q0,-${Math.min(4, bar / 2)} ${Math.min(4, bar / 2)},-${Math.min(4, bar / 2)} H${x(index) + bar / 2 - Math.min(4, bar / 2)} q${Math.min(4, bar / 2)},0 ${Math.min(4, bar / 2)},${Math.min(4, bar / 2)} V${y(0)} Z`} />);
      })() : <>
        <path d={area} fill={NAVY} fillOpacity={0.1} />
        <path d={line} fill="none" stroke={NAVY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      </>}
      {hover !== null && <g>
        <line x1={x(hover)} x2={x(hover)} y1={top} y2={y(0)} stroke="#9CA3AF" strokeWidth={1} />
        {unit === 'DAY' && <circle cx={x(hover)} cy={y(points[hover].visits)} r={5} fill={NAVY} stroke="#fff" strokeWidth={2} />}
      </g>}
      {unit === 'DAY' && hover === null && points.length > 0 && <circle cx={x(points.length - 1)} cy={y(points[points.length - 1].visits)} r={4} fill={NAVY} stroke="#fff" strokeWidth={2} />}
    </svg>
    {shown && hover !== null && !drag && <div role="status" className="pointer-events-none absolute top-14 z-10 w-52 rounded-xl border border-gray-100 bg-white p-3 text-xs shadow-lg"
      style={{ left: Math.min(Math.max(0, x(hover) + 12), width - 212) }}>
      <p className="mb-1.5 font-semibold text-haven-ink first-letter:uppercase">{dayLabel(shown.date, true)}{shown.hour !== null ? `, ${hourText(shown.hour)}` : ''}</p>
      <p className="flex items-center justify-between gap-3 py-0.5"><span className="flex items-center gap-1.5 text-gray-500"><span className="h-0.5 w-3 rounded-full" style={{ background: NAVY }} aria-hidden="true" />Visites</span><strong className="text-sm text-haven-ink">{number(shown.visits)}</strong></p>
      {shown.pages !== null && <p className="flex justify-between gap-3 py-0.5 text-gray-500"><span>Pages vues</span><strong className="text-haven-ink">{number(shown.pages)}</strong></p>}
      {shown.paid !== null && <p className="flex justify-between gap-3 py-0.5 text-gray-500"><span>Réservations payées</span><strong className="text-haven-ink">{number(shown.paid)}</strong></p>}
      {shown.hour === null && <p className="mt-1.5 text-[11px] text-gray-400">Cliquez pour voir ce jour heure par heure.</p>}
    </div>}
    <p className="mt-1 text-xs text-gray-400">Glissez sur le graphique pour zoomer · cliquez un jour pour le voir heure par heure (heure de Paris) · une visite compte à l’heure de son arrivée sur le site.</p>
  </div>;
}

/** Horizontal bars with the value at the tip; the bar's title gives the share on hover. */
export function BarList({ rows, total, empty }: { rows: { label: string; count: number }[]; total: number; empty: string }) {
  const max = Math.max(...rows.map(row => row.count), 1);
  if (!rows.length) return <p className="py-6 text-center text-sm text-gray-400">{empty}</p>;
  return <ul className="space-y-2.5">
    {rows.map(row => <li key={row.label} className="text-sm" title={`${row.label} : ${number(row.count)} (${total ? percent(row.count / total * 100) : '—'})`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-gray-700">{row.label}</span>
        <span className="shrink-0 font-semibold text-haven-ink">{number(row.count)}<span className="ml-1.5 text-xs font-normal text-gray-400">{total ? percent(row.count / total * 100) : ''}</span></span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full" style={{ width: `${Math.max(2, row.count / max * 100)}%`, background: NAVY }} /></div>
    </li>)}
  </ul>;
}

const STEP_HELP: Record<string, string> = {
  visit: 'Visites du site (une visite = un onglet ouvert, pas une personne).',
  search: 'Visites ayant lancé au moins une recherche.',
  listing: 'Visites ayant ouvert au moins une fiche logement.',
  booking_start: 'Visites ayant ouvert le formulaire de réservation.',
  checkout: 'Visites arrivées sur la page de paiement Stripe.',
  payment_return: 'Visites revenues de Stripe après un paiement.',
};
/** The booking path measured by the audience tool: each step counted once per visit, so step-to-step shares compare the same population. */
function Funnel({ counts }: { counts: { key: string; label: string; count: number }[] }) {
  const base = Math.max(counts[0]?.count || 0, 1);
  return <ol className="space-y-3">
    {counts.map((step, index) => {
      const previous = index ? counts[index - 1].count : 0;
      const kept = index && previous ? Math.round(step.count / previous * 100) : null;
      return <li key={step.key}>
        {kept !== null && <p className="mb-1 ml-1 text-xs text-gray-400">↓ {kept} % des visites de l’étape précédente</p>}
        <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-3">
          <span className="text-gray-700 sm:w-48 sm:shrink-0">{index + 1}. {step.label}<span className="block text-[11px] text-gray-400">{STEP_HELP[step.key]}</span></span>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="relative h-6 min-w-0 flex-1 rounded-r-[4px] bg-gray-50" title={`${step.label} : ${number(step.count)}`}>
              <div className="h-6 rounded-r-[4px]" style={{ width: `${Math.max(1, step.count / base * 100)}%`, background: NAVY }} />
            </div>
            <span className="w-16 shrink-0 text-right font-semibold text-haven-ink">{number(step.count)}</span>
          </div>
        </div>
      </li>;
    })}
  </ol>;
}

/** Visits by hour of the day (Paris time). */
function Hours({ hours }: { hours: Record<string, number> }) {
  const values = Array.from({ length: 24 }, (_, hour) => hours[String(hour)] || 0);
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return <div>
    <div className="flex h-32 items-end gap-[2px]" role="img" aria-label={`Visites par heure ; pic à ${peak} h`}>
      {values.map((value, hour) => <div key={hour} className="group relative flex h-full flex-1 items-end" title={`${hour} h – ${hour + 1} h : ${number(value)} visite${value > 1 ? 's' : ''}`}>
        <div className="w-full rounded-t-[4px] transition-opacity group-hover:opacity-70" style={{ height: `${Math.max(value ? 4 : 0, value / max * 100)}%`, background: NAVY }} />
      </div>)}
    </div>
    <div className="mt-1 flex justify-between text-[11px] text-gray-400"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
    {values.some(Boolean) && <p className="mt-2 text-xs text-gray-500">Heure la plus active : <strong className="text-haven-ink">{peak} h – {peak + 1} h</strong></p>}
  </div>;
}

/** Share of visits by device: one segmented bar (2px gaps), legend with values. */
function Devices({ devices }: { devices: Record<string, number> }) {
  const order = ['mobile', 'desktop', 'tablet'];
  const total = order.reduce((sum, key) => sum + (devices[key] || 0), 0);
  if (!total) return <p className="py-6 text-center text-sm text-gray-400">Pas encore de visite.</p>;
  return <div>
    <div className="flex h-4 gap-[2px] overflow-hidden rounded-[4px]">
      {order.filter(key => devices[key]).map(key => <div key={key} title={`${DEVICE_LABELS[key]} : ${percent(devices[key] / total * 100)}`} style={{ width: `${devices[key] / total * 100}%`, background: DEVICE_COLORS[key] }} />)}
    </div>
    <ul className="mt-4 space-y-2 text-sm">
      {order.map(key => <li key={key} className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-gray-700"><span className="h-3 w-3 rounded-[3px]" style={{ background: DEVICE_COLORS[key] }} aria-hidden="true" />{DEVICE_LABELS[key]}</span>
        <span className="font-semibold text-haven-ink">{percent((devices[key] || 0) / total * 100)}<span className="ml-1.5 text-xs font-normal text-gray-400">{number(devices[key] || 0)}</span></span>
      </li>)}
    </ul>
  </div>;
}

/**
 * Audience et acquisition (Statistiques, refonte du 9 décembre): visits and sources, the booking path, searches, then the
 * secondary details folded away. Haven's own measurement: anonymous, without cookies, exempt from consent.
 */
export function AdminAudience({ listings, period, includeTests, demand, onOpenListing }: { listings: Listing[]; period: Period; includeTests: boolean; demand?: CityDemand[] | null; onOpenListing?: (listingId: string) => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const last = addDays(period.to, -1);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await authenticatedFetch(`/api/admin/analytics?from=${period.from}&to=${last}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Audience indisponible.');
      setData(payload);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Audience indisponible.'); }
    finally { setLoading(false); }
  }, [period.from, last]);
  useEffect(() => { void load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const dates = datesBetween(data.from, data.to);
    const byDate = new Map(data.current.map(day => [day.date, day]));
    const paid = data.paid.filter(item => includeTests || !item.isTest);
    const paidByDate = new Map<string, number>();
    for (const item of paid) paidByDate.set(item.date, (paidByDate.get(item.date) || 0) + 1);
    const total = sumDays(data.current);
    const titles = new Map(listings.map(listing => [listing.id, listing.title]));
    const searches = Object.values(total.cities).reduce((sum, count) => sum + count, 0);
    const attributed = Object.values(total.conversions || {}).reduce((sum, count) => sum + count, 0);
    return {
      dates, byDate, paidByDate, total, searches, attributed,
      returns: total.funnel.payment_return || 0,
      paidCount: paid.length, revenue: paid.reduce((sum, item) => sum + item.amount, 0),
      funnel: FUNNEL_STEPS.map(step => ({ key: step, label: FUNNEL_LABELS[step], count: total.funnel[step] || 0 })),
      sources: topEntries(total.sources, 6).map(row => ({ label: SOURCE_LABELS[row.key] || row.key, count: row.count })),
      pages: topEntries(total.pages, 7).map(row => ({ label: PAGE_LABELS[row.key] || row.key, count: row.count })),
      cities: topEntries(total.cities, 8).map(row => ({ label: row.key, count: row.count })),
      listings: topEntries(total.listings, 8).map(row => ({ id: row.key, label: row.key === 'Autres' ? 'Autres' : titles.get(row.key) || 'Annonce retirée', count: row.count })),
    };
  }, [data, includeTests, listings]);
  const periodText = `du ${dayLabel(period.from)} au ${dayLabel(last)}`;
  const empty = (demand || []).filter(city => city.emptySearches > 0).sort((a, b) => b.emptySearches - a.emptySearches).slice(0, 8);

  return <section className="space-y-6">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <p className="max-w-2xl text-sm text-gray-500">Mesure anonyme et sans cookie, exemptée de consentement par la CNIL : aucun identifiant, aucune adresse IP, aucune donnée transmise à un tiers. Seuls des totaux par jour sont conservés (25 mois). Les visites de test ne peuvent pas être reconnues : elles sont toutes comptées ; le réglage « données de test » ne s’applique qu’aux réservations payées. L’audience n’est pas ventilée par ville ni par logement, sauf pour les recherches et les consultations.</p>
      <button type="button" onClick={() => void load()} aria-label="Actualiser l’audience" className="flex min-h-11 min-w-11 items-center justify-center self-start rounded-full border border-gray-200 text-haven-ink">{loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
    </div>

    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {!view && !error && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Chargement de l’audience…</p>}

    {view && <>
      {view.total.sessions === 0 && <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-5 text-sm text-gray-500">Aucune visite enregistrée sur cette période. Les chiffres apparaissent ici environ une minute après les visites.</p>}

      <h3 className="text-lg font-bold text-haven-ink">1. Combien de visites, et d’où viennent-elles ? <span className="text-sm font-normal text-gray-500">({periodText})</span></h3>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Visites" value={number(view.total.sessions)} hint={`${number(view.total.pageviews)} pages vues. Une visite n’est pas une personne : la même personne peut venir plusieurs fois.`} />
        <Kpi label="Inscriptions" value={number(view.total.signups)} hint="Comptes créés depuis le site." />
        <Kpi label="Réservations payées" value={number(view.paidCount)} hint={`Source : les paiements (autre système que l’audience), datés du paiement. ${formatEuros(view.revenue)} payés par les locataires.`} />
        <Kpi label="Recherches" value={number(view.searches)} hint={`Dont ${number(view.total.recurringSearches)} en récurrence. Une même visite peut chercher plusieurs fois.`} />
      </div>
      <Card title="Visites" subtitle={`${periodText} · survolez la courbe (ou utilisez les flèches du clavier) pour le détail.`}>
        <VisitsChart dates={view.dates} byDate={view.byDate} paidByDate={view.paidByDate} />
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-gray-500 hover:text-haven-ink">Voir les chiffres jour par jour</summary>
          <div className="mt-2 flex justify-end"><ExportButton filename={`audience-${period.from}`} what="jours" heading={['Haven · Audience par jour', `Période : du ${period.from} au ${last} inclus`, 'Visites de test non identifiables (toutes comptées)', includeTests ? 'Réservations de test incluses' : 'Réservations de test exclues']}
            header={['Jour', 'Visites', 'Pages vues', 'Réservations payées']} rows={view.dates.map(date => [date, view.byDate.get(date)?.sessions || 0, view.byDate.get(date)?.pageviews || 0, view.paidByDate.get(date) || 0])} /></div>
          <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-gray-100">
            <table className="haven-table haven-table--compact haven-table--stats w-full text-left text-xs">
              <thead className="sticky top-0 bg-gray-50 text-gray-500"><tr><th className="p-2">Jour</th><th className="p-2 text-right">Visites</th><th className="p-2 text-right">Pages vues</th><th className="p-2 text-right">Réservations payées</th></tr></thead>
              <tbody className="divide-y divide-gray-100">{[...view.dates].reverse().map(date => <tr key={date}><td data-label="Jour" className="p-2 first-letter:uppercase">{dayLabel(date, true)}</td><td data-label="Visites" className="p-2 text-right">{number(view.byDate.get(date)?.sessions || 0)}</td><td data-label="Pages vues" className="p-2 text-right">{number(view.byDate.get(date)?.pageviews || 0)}</td><td data-label="Réservations payées" className="p-2 text-right">{number(view.paidByDate.get(date) || 0)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="D’où viennent les visites" subtitle="Site d’origine ou campagne (utm_source), à l’arrivée sur le site."><BarList rows={view.sources} total={view.total.sessions} empty="Pas encore de visite." /></Card>
        <Card title="Paiements attribués à une source" subtitle={`Dernière source connue du visiteur dans les 30 jours avant le paiement. ${view.returns ? `${number(view.attributed)} attribué${view.attributed > 1 ? 's' : ''} sur ${number(view.returns)} retour${view.returns > 1 ? 's' : ''} de paiement mesuré${view.returns > 1 ? 's' : ''} (${number(Math.max(0, view.returns - view.attributed))} sans source).` : ''} Une source attribuée ne prouve pas à elle seule la cause de la réservation.`}>
          <BarList rows={topEntries(view.total.conversions || {}, 6).map(row => ({ label: SOURCE_LABELS[row.key] || row.key, count: row.count }))} total={view.attributed} empty="Aucun paiement attribué sur la période." />
        </Card>
      </div>

      <h3 className="text-lg font-bold text-haven-ink">2. Quel parcours jusqu’à la réservation ?</h3>
      <Card title="Parcours mesuré par l’audience" subtitle="Chaque étape est comptée une fois par visite : les parts d’une étape à l’autre portent sur les mêmes visites.">
        <Funnel counts={view.funnel} />
        <p className="mt-4 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">Réservations réellement payées sur la période : <strong className="text-haven-ink">{number(view.paidCount)}</strong>. Elles viennent des paiements, pas de l’audience (un paiement fait depuis un appareil qui refuse la mesure n’apparaît pas dans le parcours) : aucun taux n’est calculé entre les visites et ce chiffre.</p>
      </Card>

      <h3 className="text-lg font-bold text-haven-ink">3. Que cherchent les visiteurs ?</h3>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Villes recherchées" subtitle={`Ville saisie dans la recherche, jamais une adresse. Ce sont des recherches, pas des personnes · ${periodText}`}><BarList rows={view.cities} total={view.searches} empty="Aucune recherche sur la période." /></Card>
        <Card title="Logements les plus consultés" subtitle="Une consultation par visite et par logement.">
          <BarList rows={view.listings} total={Object.values(view.total.listings).reduce((sum, count) => sum + count, 0)} empty="Aucune fiche consultée sur la période." />
          {onOpenListing && view.listings.some(row => row.id !== 'Autres' && listings.some(item => item.id === row.id)) && <div className="mt-3 flex flex-wrap gap-2">{view.listings.filter(row => row.id !== 'Autres' && listings.some(item => item.id === row.id)).slice(0, 4).map(row => <button key={row.id} type="button" onClick={() => onOpenListing(row.id)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-haven-ink">{row.label}</button>)}</div>}
        </Card>
        <Card title="Recherches sans résultat" subtitle="Recherches dans une ville sans logement disponible, sur les 4 dernières semaines (période fixe, indépendante du filtre). Ne mesure pas un nombre de clients perdus.">
          {demand === undefined ? <Loader2 size={16} className="animate-spin text-gray-400" /> : demand === null ? <p className="text-sm text-gray-500">Indisponible (droit de lecture des annonces nécessaire).</p>
            : <BarList rows={empty.map(city => ({ label: city.name, count: city.emptySearches }))} total={empty.reduce((sum, city) => sum + city.emptySearches, 0)} empty="Aucune recherche sans résultat sur 4 semaines." />}
        </Card>
      </div>

      <details className="rounded-3xl border border-gray-100 bg-white p-5">
        <summary className="cursor-pointer font-bold text-haven-ink">4. Détails de l’audience (pages, appareils, heures)</summary>
        <div className="mt-4 grid gap-6 lg:grid-cols-3">
          <div><p className="mb-3 text-sm font-semibold text-haven-ink">Pages les plus vues</p><BarList rows={view.pages} total={view.total.pageviews} empty="Aucune page vue sur la période." /></div>
          <div><p className="mb-3 text-sm font-semibold text-haven-ink">Appareils</p><Devices devices={view.total.devices} /></div>
          <div><p className="mb-3 text-sm font-semibold text-haven-ink">Heures de visite (heure de Paris)</p><Hours hours={view.total.hours} /></div>
        </div>
      </details>
    </>}
  </section>;
}
