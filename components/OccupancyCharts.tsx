import { useEffect, useRef, useState } from 'react';

/**
 * Occupancy charts of Statistiques (9 December, Paul: « plus visuel, plus lisible »).
 * - OccupancyTrend: the occupancy rate over time, one navy line on a 10 % wash, with a crosshair that gives the night
 *   counts behind each rate (mouse, touch and keyboard), the last value written at the end of the line.
 * - FillMeters: one row per period, a bar from 0 to 100 % of the open capacity, booked nights in navy and requests
 *   still waiting in a lighter step of the same blue, the figures written beside each bar.
 * Both keep the exact table elsewhere on the page (« Voir les valeurs exactes »).
 */
export type RatePoint = { key: string; label: string; longLabel: string; open: number; booked: number; pending: number; rate: number | null };

const NAVY = '#0B245B';
const WAITING = '#6F8FD8';
const TRACK = '#E6EBF4';
const GRID = '#EEF0F3';
const percent = (value: number | null) => value === null ? 'indisponible' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const number = (value: number) => value.toLocaleString('fr-FR');

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round % ticks (0, 5, 10… or 0, 25, 50…): at most 5 steps, never above 100 %. */
function axisTicks(max: number) {
  const step = [5, 10, 20, 25].find(value => Math.ceil(Math.max(max, 1) / value) <= 5) || 25;
  const top = Math.min(100, Math.max(step * 2, Math.ceil(Math.max(max, 1) / step) * step));
  return Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step);
}

export function OccupancyTrend({ points, label, todayKey }: { points: RatePoint[]; label: string; todayKey?: string }) {
  const [box, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 4) return <FillMeters rows={points} label={label} />; // too few points for a line: one bar per period reads better
  const height = 230, left = 40, right = 52, top = 16, bottom = 30;
  const ticks = axisTicks(Math.max(0, ...points.map(point => point.rate ?? 0)));
  const top100 = ticks[ticks.length - 1];
  // Periods after today are only what is already booked: a hairline marks where the future starts.
  const firstFuture = todayKey ? points.findIndex(point => point.key > todayKey) : -1;
  const x = (index: number) => left + index * (width - left - right) / Math.max(1, points.length - 1);
  const y = (value: number) => top + (height - top - bottom) * (1 - value / top100);
  // A period without any open night has no rate: the line breaks there instead of falling to 0 %.
  const segments: { index: number; rate: number }[][] = [];
  points.forEach((point, index) => { if (point.rate === null) { segments.push([]); return; } if (!segments.length) segments.push([]); segments[segments.length - 1].push({ index, rate: point.rate }); });
  const paths = segments.filter(segment => segment.length).map(segment => {
    const line = segment.map((item, position) => `${position ? 'L' : 'M'}${x(item.index).toFixed(1)},${y(item.rate).toFixed(1)}`).join(' ');
    return { line, area: `${line} L${x(segment[segment.length - 1].index).toFixed(1)},${y(0)} L${x(segment[0].index).toFixed(1)},${y(0)} Z` };
  });
  const labelEvery = Math.ceil(points.length / Math.max(2, Math.floor((width - left - right) / 74)));
  const last = [...points].reverse().find(point => point.rate !== null);
  const lastIndex = last ? points.lastIndexOf(last) : -1;
  const pick = (clientX: number, element: SVGSVGElement) => {
    const rect = element.getBoundingClientRect();
    setActive(Math.max(0, Math.min(points.length - 1, Math.round((clientX - rect.left - left) / Math.max(1, rect.width - left - right) * (points.length - 1)))));
  };
  const shown = active === null ? null : points[active];
  return <div ref={box} className="relative">
    <svg width={width} height={height} role="img" aria-label={`${label}. Utilisez les flèches pour parcourir les périodes.`} tabIndex={0} className="block touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-haven-navy/40 rounded-lg"
      onPointerMove={event => pick(event.clientX, event.currentTarget)} onPointerDown={event => pick(event.clientX, event.currentTarget)} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
      onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); setActive(previous => Math.max(0, Math.min(points.length - 1, (previous ?? points.length - 1) + (event.key === 'ArrowRight' ? 1 : -1)))); } }}>
      {ticks.map(tick => <g key={tick}>
        <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={GRID} strokeWidth={1} />
        <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill="#6B7280">{tick} %</text>
      </g>)}
      {points.map((point, index) => index % labelEvery === 0 && <text key={point.key} x={x(index)} y={height - 9} textAnchor={index === 0 ? 'start' : 'middle'} fontSize="11" fill="#6B7280">{point.label}</text>)}
      {paths.map((path, index) => <g key={index}><path d={path.area} fill={NAVY} fillOpacity={0.1} /><path d={path.line} fill="none" stroke={NAVY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></g>)}
      {firstFuture > 0 && <g>
        <rect x={(x(firstFuture - 1) + x(firstFuture)) / 2} y={top} width={width - right - (x(firstFuture - 1) + x(firstFuture)) / 2} height={y(0) - top} fill="#F6F7F9" />
        <text x={(x(firstFuture - 1) + x(firstFuture)) / 2 + 6} y={top + 10} fontSize="10" fill="#6B7280">À venir : déjà réservé</text>
      </g>}
      {points.map((point, index) => point.rate === null && <text key={`gap-${point.key}`} x={x(index)} y={y(0) - 6} textAnchor="middle" fontSize="10" fill="#9CA3AF">—</text>)}
      {shown && active !== null && <g>
        <line x1={x(active)} x2={x(active)} y1={top} y2={y(0)} stroke="#9CA3AF" strokeWidth={1} />
        {shown.rate !== null && <circle cx={x(active)} cy={y(shown.rate)} r={5} fill={NAVY} stroke="#fff" strokeWidth={2} />}
      </g>}
      {active === null && last && <g>
        <circle cx={x(lastIndex)} cy={y(last.rate!)} r={4} fill={NAVY} stroke="#fff" strokeWidth={2} />
        <text x={x(lastIndex) + 8} y={y(last.rate!)} dy="0.32em" fontSize="12" fontWeight={700} fill="#111827">{percent(last.rate)}</text>
      </g>}
    </svg>
    {shown && active !== null && <div role="status" className="pointer-events-none absolute top-1 z-10 w-56 rounded-xl border border-gray-100 bg-white p-3 text-xs shadow-lg"
      style={{ left: Math.min(Math.max(0, x(active) + 12), width - 228) }}>
      <p className="mb-1.5 font-semibold text-haven-ink first-letter:uppercase">{shown.longLabel}</p>
      <p className="flex items-center justify-between gap-3 py-0.5"><span className="flex items-center gap-1.5 text-gray-500"><span className="h-0.5 w-3 rounded-full" style={{ background: NAVY }} aria-hidden="true" />Occupation</span><strong className="text-sm text-haven-ink">{percent(shown.rate)}</strong></p>
      <p className="flex justify-between gap-3 py-0.5 text-gray-500"><span>Nuits réservées</span><strong className="text-haven-ink">{number(shown.booked)}</strong></p>
      <p className="flex justify-between gap-3 py-0.5 text-gray-500"><span>Nuits ouvertes</span><strong className="text-haven-ink">{number(shown.open)}</strong></p>
      {shown.pending > 0 && <p className="flex justify-between gap-3 py-0.5 text-gray-500"><span>En attente</span><strong className="text-haven-ink">{number(shown.pending)}</strong></p>}
    </div>}
  </div>;
}

/** One row per period: how full it is, against 100 % of the open capacity. */
export function FillMeters({ rows, label }: { rows: RatePoint[]; label: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-gray-400">Aucune donnée sur la période.</p>;
  const anyPending = rows.some(row => row.pending > 0);
  return <div>
    <ul className="space-y-3" aria-label={label}>
      {rows.map(row => {
        const bookedShare = row.open ? Math.min(100, row.booked / row.open * 100) : 0;
        const pendingShare = row.open ? Math.min(100 - bookedShare, row.pending / row.open * 100) : 0;
        return <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[9.5rem_minmax(0,1fr)_8.5rem]"
          title={`${row.longLabel} : ${percent(row.rate)} — ${row.booked} nuits réservées sur ${row.open} ouvertes${row.pending ? `, ${row.pending} en attente` : ''}`}>
          <span className="truncate text-sm text-gray-700 first-letter:uppercase">{row.label}</span>
          <span className="text-right text-sm sm:order-3"><strong className="text-haven-ink">{percent(row.rate)}</strong><span className="ml-1.5 text-xs text-gray-400">{number(row.booked)}/{number(row.open)} n.</span></span>
          <span className="col-span-2 flex h-3 gap-[2px] overflow-hidden rounded-full sm:order-2 sm:col-span-1" style={{ background: TRACK }}
            role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.rate ?? undefined} aria-label={`${row.longLabel} : ${percent(row.rate)}`}>
            {bookedShare > 0 && <span className="h-full rounded-full" style={{ width: `${Math.max(1.5, bookedShare)}%`, background: NAVY }} />}
            {pendingShare > 0 && <span className="h-full rounded-full" style={{ width: `${Math.max(1.5, pendingShare)}%`, background: WAITING }} />}
          </span>
        </li>;
      })}
    </ul>
    <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-full" style={{ background: NAVY }} />Nuits réservées</span>
      {anyPending && <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-full" style={{ background: WAITING }} />Demandes en attente (non comptées)</span>}
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-full" style={{ background: TRACK }} />Nuits encore libres (barre entière = 100 % de la capacité ouverte)</span>
    </p>
  </div>;
}
