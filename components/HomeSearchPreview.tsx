import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, Plus, Repeat2, Search, X } from 'lucide-react';
import { DateRangePicker } from './DateRangePicker';
import './HomeSearchPreview.css';
import { CityAutocomplete } from './CityAutocomplete';
import { Link, useNavigate } from 'react-router-dom';
import { MAX_STAY_NIGHTS } from '../services/stay';
import { readHomeSearchDraft, saveHomeSearchDraft } from '../services/homeSearchDraft';

type Mode = 'single' | 'recurring';
type Period = { id: number; start: string; end: string };
const frenchNumberStem = (number: number): string => {
  const units = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  if (number < 17) return units[number];
  if (number < 20) return `dix-${units[number - 10]}`;
  if (number < 100) {
    const base = number >= 80 ? 80 : number >= 60 ? 60 : Math.floor(number / 10) * 10;
    const tens: Record<number, string> = { 20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante', 80: 'quatre-vingt' };
    const remainder = number - base;
    return tens[base] + (remainder ? `${base !== 80 && (remainder === 1 || remainder === 11) ? '-et-' : '-'}${frenchNumberStem(remainder)}` : '');
  }
  const scale = number < 1000 ? 100 : number < 1000000 ? 1000 : number < 1000000000 ? 1000000 : 1000000000;
  const names: Record<number, string> = { 100: 'cent', 1000: 'mille', 1000000: 'million', 1000000000: 'milliard' };
  const count = Math.floor(number / scale);
  const prefix = count === 1 && scale <= 1000 ? '' : `${frenchNumberStem(count)}-`;
  return `${prefix}${names[scale]}${number % scale ? `-${frenchNumberStem(number % scale)}` : ''}`;
};
const periodLabel = (index: number) => {
  const stem = frenchNumberStem(index + 1);
  const ordinal = index === 0 ? 'premier' : index === 1 ? 'second' : `${stem.replace(/cinq$/, 'cinqu').replace(/neuf$/, 'neuv').replace(/e$/, '')}ième`;
  return `Dates du ${ordinal} séjour`;
};
const nightsBetween = (start: string, end: string) => start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) : 0;
export function HomeSearchPreview({ recurringRequest = 0, restoreDraft = false }: { recurringRequest?: number; restoreDraft?: boolean }) {
  const id = useId();
  const navigate = useNavigate();
  const form = useRef<HTMLFormElement>(null);
  // Point 21: back from the recurring guide, the city and periods already typed come back (this tab only).
  const [draft] = useState(() => restoreDraft ? readHomeSearchDraft() : null);
  const [cityCode, setCityCode] = useState(draft?.cityCode || '');
  const nextPeriodId = useRef(Math.max(3, (draft?.periods.length || 0) + 1));
  const [mode, setMode] = useState<Mode | null>(restoreDraft ? 'recurring' : null);
  useEffect(() => {
    if (recurringRequest > 0) setMode('recurring');
  }, [recurringRequest]);
  const [location, setLocation] = useState(draft?.location || '');
  const [arrival, setArrival] = useState('');
  const [departure, setDeparture] = useState('');
  const [periods, setPeriods] = useState<Period[]>(() => {
    const kept = (draft?.periods || []).map((period, index) => ({ id: index + 1, ...period }));
    while (kept.length < 2) kept.push({ id: kept.length + 1, start: '', end: '' });
    return kept;
  });
  useEffect(() => {
    if (mode === 'recurring') saveHomeSearchDraft({ location, cityCode, periods: periods.map(({ start, end }) => ({ start, end })) });
  }, [mode, location, cityCode, periods]);
  // Focus on the first field still to fill in: the city, then the first period without dates, else the search button.
  useEffect(() => {
    if (!restoreDraft) return;
    const timer = window.setTimeout(() => {
      const root = form.current;
      if (!root) return;
      const target = !draft?.location || !draft.cityCode ? root.querySelector<HTMLElement>(`[id="${id}-location"]`)
        : [...root.querySelectorAll<HTMLElement>('.home-search-period')].find((_section, index) => !periods[index]?.start || !periods[index]?.end)?.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')
          || root.querySelector<HTMLElement>('.home-search-submit');
      target?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(timer);
    // Once, when the page opens.
  }, []);
  const completePeriods = periods.filter(period => nightsBetween(period.start, period.end) > 0);
  const overlappingIds = new Set(completePeriods.filter(period => completePeriods.some(other =>
    other.id !== period.id && period.start < other.end && other.start < period.end
  )).map(period => period.id));
  const totalNights = completePeriods.reduce((sum, period) => sum + nightsBetween(period.start, period.end), 0);
  const singleNights = nightsBetween(arrival, departure);
  const ready = Boolean(mode && cityCode && location.trim() && (mode === 'single' ? singleNights > 0 : completePeriods.length === periods.length && overlappingIds.size === 0));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const stays = mode === 'single' ? [{ start: arrival, end: departure }] : [...periods].sort((a, b) => a.start.localeCompare(b.start));
    const params = new URLSearchParams({ city: location, cityCode, start: stays[0].start, end: stays[0].end });
    if (mode === 'recurring') params.set('periods', JSON.stringify(stays.map(({ start, end }) => ({ start, end }))));
    navigate(`/search?${params}`);
  };

  return <div className="home-search-preview">
    <form ref={form} className="home-search-card" onSubmit={submit} aria-label="Préparer ma recherche de logement">
      <div className="home-search-modes" role="group" aria-label="Type de réservation">
        {([
          { value: 'single' as const, title: 'Réservation unique', description: 'Quelques nuits, une semaine ou plus', Icon: CalendarDays },
          { value: 'recurring' as const, title: 'Récurrence', description: 'Réservez tous vos séjours à l’avance et payez-les au fil de l’eau.', Icon: Repeat2 },
        ]).map(({ value, title, description, Icon }) => <div key={value} className={`home-search-mode ${mode === value ? 'is-active' : ''}`}>
          <button type="button" aria-pressed={mode === value} className="home-search-mode-select"
          onClick={() => { setMode(value); }}>
          <span className="home-search-mode-title"><Icon size={21} aria-hidden="true" /><span>{title}</span><span className="home-search-choice" aria-hidden="true">{mode === value && <Check size={12} />}</span></span>
          <span className="home-search-mode-description">{description}</span>
          </button>
        </div>)}
      </div>
      <div className="home-search-info-row"><Link to="/reservation-recurrente" className="home-search-info-link">+ d’infos sur la réservation récurrente</Link></div>

      <label className="home-search-label" htmlFor={`${id}-location`}>Lieu de la recherche</label>
      <div className="home-search-location">
        <CityAutocomplete inputId={`${id}-location`} ariaLabel="Lieu de la recherche" value={location}
          placeholder="Rechercher une ville ou une adresse"
          onChange={value => { setLocation(value); setCityCode(''); }}
          onSelect={place => setCityCode(place.cityCode || '')} />
      </div>

      {mode && <>
      {mode === 'single' ? <>
        <div className="home-search-single-dates">
          <p className="home-search-label">Dates du séjour</p>
          <div className="home-search-date-picker">
            <DateRangePicker maxNights={MAX_STAY_NIGHTS} startDate={arrival} endDate={departure}
              onChange={(start, end) => { setArrival(start); setDeparture(end); }} />
          </div>
        </div>
        {singleNights > 0 && <p className="home-search-detail"><strong>{singleNights} nuit{singleNights > 1 ? 's' : ''}</strong></p>}
      </> : <>
        <div className="home-search-periods">
          {periods.map((period, index) => <section key={period.id} aria-label={periodLabel(index)} className="home-search-period">
            <div className="home-search-period-heading">
              <h2 className="home-search-label">{periodLabel(index)}</h2>
              {periods.length > 2 && <button type="button" className="home-search-remove-period" aria-label={`Supprimer le séjour ${index + 1}`}
                onClick={() => { setPeriods(previous => previous.filter(item => item.id !== period.id)); }}><X size={16} aria-hidden="true" /></button>}
            </div>
            <div className="home-search-date-picker">
              <DateRangePicker maxNights={MAX_STAY_NIGHTS} startDate={period.start} endDate={period.end}
                otherStays={periods.flatMap((item, itemIndex) => item.id === period.id ? [] : [{ start: item.start, end: item.end, label: `Séjour ${itemIndex + 1}` }])}
                onChange={(start, end) => { setPeriods(previous => previous.map(item => item.id === period.id ? { ...item, start, end } : item)); }} />
            </div>
            {overlappingIds.has(period.id) && <p className="home-search-period-error" role="alert">Ces dates chevauchent un autre séjour. Choisis une autre période.</p>}
          </section>)}
          <button type="button" className="home-search-add-period" onClick={() => {
            const periodId = nextPeriodId.current++;
            setPeriods(previous => [...previous, { id: periodId, start: '', end: '' }]);
          }}><Plus size={18} aria-hidden="true" />Ajouter un nouveau séjour</button>
        </div>
        <p className="home-search-detail" aria-live="polite">{completePeriods.length ? <><strong>{completePeriods.length} séjour{completePeriods.length > 1 ? 's' : ''} renseigné{completePeriods.length > 1 ? 's' : ''} · {totalNights} nuits</strong> · </> : null}Renseigne les dates de chaque séjour avant de rechercher. Tu peux en ajouter autant que nécessaire.</p>
      </>}

      <button type="submit" className="home-search-submit" disabled={!ready}><Search size={18} aria-hidden="true" />Rechercher<ArrowRight size={18} aria-hidden="true" /></button>

      </>}
    </form>
  </div>;
}
