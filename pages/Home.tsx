import { PRICE_COMPARISON, comparisonNotice, havenIsCheapest } from '../services/priceComparison';

import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Info, KeyRound, Search, CalendarRange, ShieldCheck, Sofa, Calculator } from 'lucide-react';
import { Reveal } from '../components/Reveal';
import { HomeSearchPreview } from '../components/HomeSearchPreview';
import { Logo } from '../components/Logo';
import { HavenPhotoBackground } from '../components/HavenPhotoBackground';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { ownerPublishTarget } from '../services/ownerEntry';
import { wantsRecurringSearch } from '../services/homeSearchDraft';

// Paul's own texts (translations, section titles, comparison wording) are kept word for word. The additions
// (hero label, rotating sentence, promises, steps) were proposed during the redesign and approved by him.
const container = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const sectionTitle = 'font-heading text-[2.25rem] font-normal leading-[1.08] text-haven-ink sm:text-5xl md:text-[3.5rem]';
const lead = 'text-base leading-relaxed text-haven-stone sm:text-[17px]';
const pillLight = 'inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-haven-ink hover:bg-haven-sand';

// The three promises: one icon each, all on the same soft gray (Paul's texts come from the translations, unchanged).
const VALUES = [
  { key: 'value.flexibility', icon: CalendarRange, card: 'bg-haven-sand', badge: 'bg-white text-haven-red', title: 'text-haven-ink', text: 'text-haven-stone' },
  { key: 'value.community', icon: ShieldCheck, card: 'bg-haven-sand', badge: 'bg-white text-haven-red', title: 'text-haven-ink', text: 'text-haven-stone' },
  { key: 'value.ready', icon: Sofa, card: 'bg-haven-sand', badge: 'bg-white text-haven-red', title: 'text-haven-ink', text: 'text-haven-stone' },
] as const;

/** The end of the sentence changes on its own, softly (blur and scale), like a thought being completed. */
const SITUATIONS = ['semaines d’alternance', 'stages', 'missions professionnelles', 'allers-retours entre deux villes'];

function RotatingSituation() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % SITUATIONS.length), 2600);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="relative mx-auto block h-[2.3em] max-w-[16ch] sm:h-[1.2em] sm:max-w-none">
    {SITUATIONS.map((situation, position) => {
      const active = position === index;
      return <span key={situation} aria-hidden="true"
        className="absolute inset-x-0 top-0 text-haven-red transition-[opacity,filter,transform] duration-700"
        style={{ opacity: active ? 1 : 0, filter: active ? 'blur(0)' : 'blur(6px)', transform: active ? 'none' : 'scale(0.94) translateY(0.15em)' }}>
        {situation}
      </span>;
    })}
    <span className="sr-only">{SITUATIONS.join(', ')}</span>
  </span>;
}

const PROMISES = [
  'Quelques nuits ou plusieurs semaines, selon votre besoin',
  'Plusieurs périodes de l’année réservées en une seule fois',
  'Des logements contrôlés et des membres vérifiés',
  'Remboursement intégral plus de 14 jours avant l’arrivée',
  'Paiement en ligne sécurisé',
];

const STEPS = [
  { icon: Search, title: 'Cherchez une ville et vos dates', text: 'Une seule période, ou plusieurs plages dans l’année : Haven compare les chambres libres pour chacune.' },
  { icon: CalendarRange, title: 'Réservez en une fois', text: 'Les prix de tous vos séjours sont fixés dès la réservation. Pour une série, seul le premier séjour est payé tout de suite, les suivants un mois avant chaque arrivée.' },
  { icon: KeyRound, title: 'Installez-vous', text: 'La chambre est meublée, la cuisine équipée. L’état des lieux d’entrée se fait depuis votre téléphone.' },
];

export const Home: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const searchRef = useRef<HTMLDivElement>(null);
  const [recurringRequest, setRecurringRequest] = useState(0);
  // Back from the recurring guide ("Préparer mes séjours"): Récurrence selected, the search shown. A normal visit is unchanged.
  const routerLocation = useLocation();
  const [fromRecurringGuide] = useState(() => wantsRecurringSearch(routerLocation.state));
  useEffect(() => {
    if (!fromRecurringGuide) return;
    searchRef.current?.scrollIntoView({ block: 'start' });
    // Forget the request, so that reloading the page is a normal visit again.
    navigate('.', { replace: true, state: null });
    // Once, when the page opens.
  }, []);

  const handleRecurringClick = () => {
    setRecurringRequest(count => count + 1);
    searchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Publishing needs an owner account: others sign in first, a signed-in tenant is offered owner mode (one entry point).
  const handlePublishClick = () => navigate(ownerPublishTarget(currentUser));

  const havenPrice = PRICE_COMPARISON.haven.priceEuros;

  return (
    <div className="w-full bg-haven-cream font-body text-haven-ink selection:bg-haven-navy/10">
      {/* HERO: the photo, one large title, the search. */}
      <div className="home-search-hero relative flex min-h-[680px] w-full flex-col items-center px-4 py-12 md:py-20">
        <div className="home-search-backdrop" aria-hidden="true">
          <div className="home-search-backdrop-frame"><HavenPhotoBackground /></div>
        </div>

        <div className="relative z-10 w-full max-w-4xl animate-fade-in-up text-center">
          <h1 className="mx-auto max-w-3xl font-heading text-[2.6rem] font-normal leading-[1.04] text-white sm:text-6xl md:text-7xl">
            {t('hero.title')}
          </h1>
          <p className="mx-auto mt-5 max-w-xl px-2 text-[15px] leading-relaxed text-white/75 md:text-base">
            {t('hero.subtitle')}
          </p>
          <div ref={searchRef} className="w-full scroll-mt-20 pt-8 md:pt-10">
            <HomeSearchPreview recurringRequest={recurringRequest} restoreDraft={fromRecurringGuide} />
          </div>
        </div>
      </div>

      {/* SIGNATURE: who Haven is for, in one sentence that completes itself. */}
      <section className={`${container} pb-8 pt-16 text-center md:pb-16 md:pt-28`}>
        <p className="font-heading text-[2rem] leading-[1.15] text-haven-ink sm:text-5xl">
          Une colocation prête à vivre, pour vos <RotatingSituation />
        </p>
      </section>

      {/* VALUES: three promises as tinted cards, each with its own icon, so the eye has somewhere to land. */}
      <section className={`${container} pb-20 md:pb-28`}>
        <div className="grid gap-4 md:grid-cols-3 md:gap-5">
          {VALUES.map(({ key, icon: Icon, card, badge, title, text }, index) => <Reveal key={key} delay={index * 60} className={`flex flex-col rounded-[1.75rem] p-7 sm:p-8 ${card}`}>
            <div className="flex items-center justify-between">
              <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${badge}`}><Icon size={26} strokeWidth={1.6} aria-hidden="true" /></span>
              <span className={`font-heading text-2xl ${text} opacity-60`} aria-hidden="true">0{index + 1}</span>
            </div>
            <h2 className={`mt-8 font-heading text-[1.75rem] font-normal leading-tight sm:text-[2rem] ${title}`}>{t(`${key}.title` as 'value.flexibility.title')}</h2>
            <p className={`mt-3 text-[15px] leading-relaxed sm:text-base ${text}`}>{t(`${key}.desc` as 'value.flexibility.desc')}</p>
          </Reveal>)}
        </div>
      </section>

      {/* WHAT YOU GET: a statement on the left, the concrete promises on the right. */}
      <section className={`${container} grid items-center gap-10 pb-20 md:grid-cols-2 md:gap-16 md:pb-28`}>
        <Reveal>
          <h2 className={sectionTitle}>Une chambre meublée, le temps qu’il vous faut.</h2>
        </Reveal>
        <Reveal delay={80} className="rounded-[2rem] bg-haven-sand p-6 sm:p-8">
          <ul className="divide-y divide-haven-gray">
            {PROMISES.map(promise => <li key={promise} className="flex items-center gap-4 py-3.5 text-[15px] text-haven-ink">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-haven-red text-white"><Check size={14} strokeWidth={2.5} aria-hidden="true" /></span>
              {promise}
            </li>)}
          </ul>
        </Reveal>
      </section>

      {/* HOW IT WORKS: the title sits on the page, like the other section titles; the steps in a soft panel. */}
      <section className={`${container} pb-20 md:pb-28`}>
        <Reveal className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <h2 className={sectionTitle}>Comment ça marche</h2>
          <Link to="/how-it-works" className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-full border border-gray-300 px-5 text-sm font-semibold text-haven-ink hover:bg-haven-sand md:self-auto">
            En savoir plus <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </Reveal>
        <Reveal delay={60} className="mt-10 rounded-[2rem] bg-haven-sand p-7 sm:p-10 md:p-14">
          <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
            {STEPS.map(({ icon: Icon, title, text }) => <li key={title} className="flex gap-5 md:flex-col md:gap-4">
              <Icon size={26} strokeWidth={1.5} className="mt-0.5 shrink-0 text-haven-red" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-semibold text-haven-ink sm:text-xl">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-haven-stone">{text}</p>
              </div>
            </li>)}
          </ol>
        </Reveal>
      </section>

      {/* THE PROBLEM: figures set large in red, each on a soft gray card like the promises above. */}
      <section className={`${container} pb-20 md:pb-28`}>
        <div className="max-w-3xl">
          <h2 className={sectionTitle}>{t('stats.title')}</h2>
          <p className={`mt-5 ${lead}`}>{t('stats.subtitle')}</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-4">
          {([['stats.stat1.val', 'stats.stat1.label'], ['stats.stat2.val', 'stats.stat2.label'], ['stats.stat3.val', 'stats.stat3.label'], ['stats.stat4.val', 'stats.stat4.label']] as const).map(([value, label], index) => <Reveal key={value} delay={index * 60} className="rounded-[1.75rem] bg-haven-sand p-7 sm:p-8">
            <span className="block font-heading text-5xl leading-none text-haven-red">{t(value)}</span>
            <p className="mt-4 text-[15px] leading-relaxed text-haven-stone">{t(label)}</p>
          </Reveal>)}
        </div>

        {/* Recurring search: the one dark block of the page. */}
        <Reveal className="mt-10 flex flex-col gap-5 rounded-[1.5rem] bg-haven-navy px-6 py-6 text-white sm:px-8 sm:py-7 md:flex-row md:items-center md:justify-between md:gap-8 md:px-10 md:py-8">
          <p className="max-w-2xl font-heading text-[1.2rem] font-light leading-[1.3] sm:text-2xl">{t('stats.recurring.pitch')}</p>
          <button type="button" onClick={handleRecurringClick} className={`${pillLight} shrink-0 self-start md:self-center`}>
            {t('stats.recurring.cta')} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </Reveal>
      </section>

      {/* TENANT COMPARISON */}
      <section className={`${container} pb-8 text-center md:pb-16`}>
        <h2 className={sectionTitle}>Le juste prix de la mobilité pour le locataire</h2>

        <div className="mt-8 grid items-stretch gap-3 md:mt-12 md:grid-cols-3 md:gap-4">
          <Reveal className="flex flex-col items-center justify-center rounded-[1.5rem] border border-haven-gray bg-white px-5 py-5 md:rounded-[2rem] md:p-8">
            <p className="text-base font-semibold text-haven-ink">{PRICE_COMPARISON.hotel.label}</p>
            <p className="mt-1 font-heading text-4xl text-haven-ink md:mt-3 md:text-5xl">{PRICE_COMPARISON.hotel.priceEuros} €</p>
            <p className="mt-2 text-[13px] text-haven-stone md:mt-4">{PRICE_COMPARISON.hotel.description}</p>
          </Reveal>

          <Reveal delay={60} className="flex flex-col items-center justify-center rounded-[1.5rem] border border-haven-gray bg-white px-5 py-5 md:rounded-[2rem] md:p-8">
            <p className="text-base font-semibold text-haven-ink">Airbnb</p>
            <div className="mt-2 grid w-full grid-cols-2 gap-2 md:mt-3 md:gap-3">
              {[PRICE_COMPARISON.airbnbStudio, PRICE_COMPARISON.airbnbRoom].map(offer => <div key={offer.label} className="rounded-2xl bg-haven-sand px-3 py-3 md:py-4">
                <p className="font-heading text-[1.6rem] leading-tight text-haven-ink md:text-3xl">{offer.priceEuros} €</p>
                <p className="mt-1 text-xs font-medium leading-snug text-haven-ink">{offer.label}</p>
              </div>)}
            </div>
          </Reveal>

          <Reveal delay={120} className="relative mt-2 flex flex-col items-center justify-center rounded-[1.5rem] bg-haven-navy px-5 pb-5 pt-7 text-white md:mt-0 md:rounded-[2rem] md:p-8">
            {havenIsCheapest() && <p className="absolute -top-3.5 rounded-full bg-haven-red px-4 py-1.5 text-xs font-semibold text-white">Le moins cher dans cet exemple</p>}
            <Logo white className="h-6 md:h-8" />
            <p className="mt-2 font-heading text-5xl md:mt-4 md:text-6xl">{havenPrice === null ? '—' : `${havenPrice} €`}</p>
            <p className="mt-1 text-sm text-white/70 md:mt-2">Pour ce séjour</p>
            <p className="mt-2 text-[13px] text-white/60 md:mt-3">{PRICE_COMPARISON.haven.description}</p>
          </Reveal>
        </div>
        {/* Comparative advertising: survey date, scope of prices and sources must be stated (Code de la consommation L122-1 s.). Shown on a tap, at Paul's request. */}
        <details className="group mx-auto mt-5 max-w-3xl text-haven-stone md:mt-7">
          <summary className="mx-auto inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full px-3 text-xs hover:text-haven-ink [&::-webkit-details-marker]:hidden">
            <Info size={14} aria-hidden="true" /> Détails de l’exemple
          </summary>
          <p className="mt-1 text-[10px] leading-relaxed text-haven-stone/80">{comparisonNotice()}</p>
        </details>
      </section>

      {/* OWNER YIELD COMPARISON */}
      <section className="bg-haven-sand py-20 md:py-28">
        <div className={`${container} text-center`}>
          <h2 className={sectionTitle}>Rentabilité propriétaire</h2>
          <p className={`mx-auto mt-5 max-w-2xl ${lead}`}>Exemple : T4 en ville moyenne peu tendue</p>
          <p className="mt-1 text-sm text-haven-stone">Base : occupation complète</p>

          <div className="mt-8 grid items-stretch gap-3 md:mt-12 md:grid-cols-3 md:gap-4">
            {[
              { label: 'Logement entier meublé', price: '900 €', detail: null },
              { label: 'Colocation classique', price: '1 350 €', detail: '450 € HC / chambre' },
            ].map((offer, index) => <Reveal key={offer.label} delay={index * 60} className="flex flex-col items-center justify-center rounded-[2rem] bg-white p-8">
              <p className="text-base font-semibold text-haven-ink">{offer.label}</p>
              <p className="mt-3 font-heading text-5xl text-haven-ink">{offer.price}</p>
              <p className="mt-1 text-sm text-haven-stone">/ mois</p>
              {offer.detail && <p className="mt-4 text-sm font-medium text-haven-ink">{offer.detail}</p>}
            </Reveal>)}
            <Reveal delay={120} className="relative mt-2 flex flex-col items-center justify-center rounded-[2rem] bg-haven-navy p-8 text-white md:mt-0">
              <p className="absolute -top-3.5 rounded-full bg-haven-red px-4 py-1.5 text-xs font-semibold text-white">Solution la plus rentable</p>
              <Logo white className="h-8" />
              <p className="mt-4 font-heading text-6xl">1 800 €</p>
              <p className="mt-1 text-sm text-white/70">/ mois</p>
              <p className="mt-4 text-sm font-medium">150 € / semaine par chambre</p>
              <button type="button" onClick={handlePublishClick} className={`${pillLight} mt-5`}>
                Publier un logement <ArrowRight size={16} aria-hidden="true" />
              </button>
            </Reveal>
          </div>

          <p className={`mx-auto mt-10 max-w-2xl ${lead}`}>
            Les locataires récurrents réservent plusieurs séjours, plusieurs mois à l’avance : votre calendrier se remplit plus vite et plus longtemps.
          </p>
          {/* Owner earnings simulator (Paul, 16 December 2026). */}
          <div className="mt-6 flex justify-center">
            <Link to="/simulateur-proprietaire" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-haven-navy/20 bg-white px-5 text-sm font-semibold text-haven-navy hover:bg-haven-sand">
              <Calculator size={16} aria-hidden="true" /> Simuler mes revenus <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
