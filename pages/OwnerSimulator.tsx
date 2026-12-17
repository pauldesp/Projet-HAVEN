import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BedDouble, CalendarCheck, Info, Sparkles, TrendingUp } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SIMULATOR_DEFAULTS, earningsBreakdown, simulateOwnerEarnings, type SimulatorInput } from '../services/ownerSimulator';
import { ownerPublishTarget } from '../services/ownerEntry';

/**
 * Owner earnings simulator (Paul, 16 December 2026): simple, encouraging, and careful — every figure is an estimate
 * built on the owner's own assumptions, with the legal notice right under the result.
 */
// The narrow space French uses between thousands is missing from the title typeface: a normal no-break space instead.
const euros = (value: number) => value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).replace(/\u202f/g, '\u00a0');

function Slider({ label, hint, value, min, max, step, unit, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step: number; unit: string; onChange: (value: number) => void }) {
  return <label className="block">
    <span className="flex items-baseline justify-between gap-3">
      <span className="font-semibold text-haven-ink">{label}</span>
      <span className="font-heading text-2xl text-haven-navy">{value}{unit}</span>
    </span>
    {hint && <span className="mt-0.5 block text-sm text-gray-500">{hint}</span>}
    <input type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))} className="mt-3 w-full accent-haven-red" aria-label={label} />
  </label>;
}

export const OwnerSimulator: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [input, setInput] = useState<SimulatorInput>(SIMULATOR_DEFAULTS);
  const set = (key: keyof SimulatorInput) => (value: number) => setInput(current => ({ ...current, [key]: value }));
  const result = useMemo(() => simulateOwnerEarnings(input), [input]);
  const parts = earningsBreakdown(result);
  const publish = () => navigate(ownerPublishTarget(currentUser));

  return <div className="min-h-screen bg-haven-cream px-4 py-6 sm:py-10">
    <div className="mx-auto max-w-5xl">
      <header className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-wide text-haven-red">Simulateur propriétaire</p>
        <h1 className="mt-3 font-heading text-4xl font-normal text-haven-ink sm:text-5xl">Combien pourrait vous rapporter votre colocation ?</h1>
        <p className="mt-4 text-lg text-gray-600">Trois réglages, une estimation immédiate. Vous gardez 100 % du prix des nuits et du forfait ménage : les frais de service Haven sont payés par le locataire.</p>
      </header>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section aria-label="Vos hypothèses" className="space-y-7 rounded-3xl border border-gray-200 bg-white p-6 sm:p-8">
          <Slider label="Chambres à louer" hint="Haven accueille les colocations de 2 chambres et plus." value={input.rooms} min={2} max={8} step={1} unit="" onChange={set('rooms')} />
          <Slider label="Prix par nuit et par chambre" hint={`Soit ${euros(input.nightlyPrice * 7)} la semaine par chambre.`} value={input.nightlyPrice} min={15} max={60} step={1} unit=" €" onChange={set('nightlyPrice')} />
          <Slider label="Taux d’occupation" hint="La part des nuits où vos chambres sont réservées." value={input.occupancy} min={30} max={100} step={5} unit=" %" onChange={set('occupancy')} />
          <details className="group rounded-2xl bg-haven-sand p-4">
            <summary className="cursor-pointer text-sm font-semibold text-haven-ink">Affiner : ménage et durée des séjours</summary>
            <div className="mt-5 space-y-6">
              <Slider label="Forfait ménage par séjour" value={input.cleaningFee} min={0} max={40} step={1} unit=" €" onChange={set('cleaningFee')} />
              <Slider label="Durée moyenne d’un séjour" value={input.averageStayNights} min={2} max={30} step={1} unit=" nuits" onChange={set('averageStayNights')} />
            </div>
          </details>
        </section>

        <section aria-label="Votre estimation" aria-live="polite" className="flex flex-col rounded-3xl bg-haven-navy p-6 text-white sm:p-8">
          <p className="text-sm text-white/85">Revenus estimés versés sur votre compte</p>
          <p className="mt-1 font-heading text-6xl sm:text-7xl">{euros(result.monthly)}<span className="ml-2 font-body text-lg text-white/85">/ mois</span></p>
          <p className="mt-2 text-white/85">soit environ <b className="font-semibold text-white">{euros(result.yearly)}</b> par an</p>
          <p className="mt-4 rounded-2xl bg-white/10 p-4 text-base text-white">{euros(parts.nights)} de nuits + {euros(parts.cleaning)} de ménage = <b className="font-semibold">{euros(parts.monthly)}</b> par mois avant dépenses</p>

          <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-white/10 p-4"><dt className="flex items-center gap-1.5 text-white/85"><BedDouble size={15} aria-hidden="true" />Nuits louées</dt><dd className="mt-1 text-xl font-semibold">{result.nightsPerMonth} / mois</dd></div>
            <div className="rounded-2xl bg-white/10 p-4"><dt className="flex items-center gap-1.5 text-white/85"><Sparkles size={15} aria-hidden="true" />Dont ménage</dt><dd className="mt-1 text-xl font-semibold">{euros(result.cleaning)}</dd></div>
          </dl>

          <ol className="mt-6 space-y-2 text-sm text-white/90" aria-label="Du paiement à votre compte bancaire">
            <li><b className="font-semibold text-white">1. Paiement du locataire</b> : à la réservation, en ligne.</li>
            <li><b className="font-semibold text-white">2. Lancement du virement</b> : dès que l’état des lieux d’entrée du locataire est enregistré, séjour par séjour. Haven peut le suspendre en cas de litige.</li>
            <li><b className="font-semibold text-white">3. Réception bancaire</b> : selon les délais de Stripe et de votre banque.</li>
          </ol>

          <div className="mt-auto pt-7">
            <button type="button" onClick={publish} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-6 font-semibold text-haven-ink hover:bg-haven-sand">Publier mon logement <ArrowRight size={18} aria-hidden="true" /></button>
            <Link to="/become-owner" className="mt-3 flex min-h-11 items-center justify-center text-center text-sm text-white underline underline-offset-4 hover:text-white">Voir comment ça marche pour les propriétaires</Link>
          </div>
        </section>
      </div>

      <ul className="mt-8 grid gap-3 text-base text-gray-700 sm:grid-cols-3">
        <li className="flex gap-2 rounded-2xl bg-white p-4"><CalendarCheck size={18} className="shrink-0 text-haven-red" aria-hidden="true" />Les locataires récurrents réservent plusieurs séjours à l’avance.</li>
        <li className="flex gap-2 rounded-2xl bg-white p-4"><Sparkles size={18} className="shrink-0 text-haven-red" aria-hidden="true" />Vous fixez vos prix et votre forfait ménage, chambre par chambre.</li>
        <li className="flex gap-2 rounded-2xl bg-white p-4"><TrendingUp size={18} className="shrink-0 text-haven-red" aria-hidden="true" />Vos versements arrivent après l’arrivée de chaque locataire.</li>
      </ul>

      <aside aria-label="Informations importantes" className="mt-8 flex gap-3 rounded-2xl border border-gray-200 bg-white p-5 text-sm leading-relaxed text-gray-700">
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>Simulation indicative et non contractuelle, calculée uniquement à partir des hypothèses que vous saisissez. Elle ne constitue ni une promesse ni une garantie de revenus, ni un conseil financier, fiscal ou juridique. Les revenus réels dépendent notamment de la demande, de la saison, de l’emplacement, des prix que vous fixez et des disponibilités de votre logement. Les montants sont indiqués avant impôts et charges (énergie, eau, internet, assurance, copropriété, entretien) et avant les éventuelles obligations propres à la location meublée de courte durée (déclaration en mairie, règlement de copropriété, fiscalité). Renseignez-vous auprès de votre commune et, si besoin, d’un conseiller.</p>
      </aside>
    </div>
  </div>;
};
