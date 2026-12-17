import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calculator, Check, ChevronRight, Home, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ownerPayoutExample, ownerPublishTarget } from '../services/ownerEntry';

/**
 * Photo of the owner page (point 09): a bright room with a desk and storage, to be supplied by Paul with its rights of
 * use. Until then the page keeps its cream background. Example: '/haven-chambre-proprietaire.jpg' placed in public/.
 */
const OWNER_HERO_PHOTO: { src: string; alt: string } | null = null;

/** What Haven does, and what stays with the owner: stated plainly, matching how the site works. */
const HAVEN_DOES = [
  'Vérifie l’identité et le domicile de chaque locataire avant qu’il puisse réserver',
  'Encaisse le paiement à la réservation : pas d’impayé, pas de relance',
  'Envoie vos consignes d’accès au locataire 72 heures avant son arrivée',
  'Fait réaliser les états des lieux d’entrée et de sortie, avec photos : le locataire les prend depuis son téléphone, guidé point par point',
  'Traite les signalements de vie en colocation et de ménage non fait, et intervient si un incident n’est pas réglé',
];
const YOU_DO = [
  'Décrire votre logement et tenir vos disponibilités à jour',
  'Organiser le ménage : faire réaliser un ménage des parties communes chaque semaine pendant les séjours',
  'Remettre les chambres en état entre deux locataires',
  'Répondre rapidement aux signalements des locataires : vous êtes le premier interlocuteur pour les incidents du logement (panne, fuite, équipement)',
];
const QUESTIONS = [
  { q: 'Quand suis-je payé ?', a: 'Après l’arrivée de chaque locataire, une fois son état des lieux d’entrée enregistré. Le virement part automatiquement vers votre compte bancaire, séjour par séjour. Le locataire, lui, paie dès la réservation ; une fois le virement lancé, l’argent arrive sur votre compte bancaire selon les délais de Stripe et de votre banque. Haven peut suspendre un versement en cas de litige.' },
  { q: 'Est-ce que je choisis mes locataires ?', a: 'Les locataires dont le compte a été vérifié par Haven réservent directement vos dates libres, sans demande à valider. Vous voyez qui a réservé dans votre espace, et vous bloquez à l’avance les dates où une chambre n’est pas disponible.' },
  { q: 'Et en cas de dégradation ?', a: 'Les états des lieux avec photos servent de preuve. Dans les 7 jours suivant le départ, vous déclarez la dégradation depuis vos réservations, avec photos et devis. Haven examine le dossier et la réponse du locataire ; si la dégradation est retenue, Haven prélève jusqu’à 300 € sur la carte du locataire, pour votre compte.' },
  { q: 'Puis-je annuler une réservation ?', a: 'Oui, seul, jusqu’à 30 jours avant l’arrivée ; le locataire est alors remboursé intégralement. Plus tard, seule Haven peut annuler, pour un motif sérieux.' },
  { q: 'Que dois-je faire avant de publier ?', a: 'Faire vérifier votre compte (identité et domicile), puis configurer vos versements avec Stripe (identité et compte bancaire). Haven vérifie ensuite votre annonce avant sa mise en ligne.' },
];
const STANDARDS = [
  'Un logement décent, propre et en bon état, adapté à la vie à plusieurs',
  'Des chambres meublées : lit et literie, rangement, bureau, éclairage et occultation',
  'Une cuisine équipée et des parties communes fonctionnelles',
  'Pour chaque chambre, au moins une option : salle de bain privée, bureau, verrou ou armoire',
];

export const BecomeOwner: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  // One entry point (point 15): a signed-in tenant is offered the switch to owner mode on the sign-in page.
  const startPublishing = () => navigate(ownerPublishTarget(currentUser));
  const example = ownerPayoutExample();
  const showExample = (event: React.MouseEvent) => {
    event.preventDefault();
    const target = document.getElementById('earn-title');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  };

  const actions = <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
    <button type="button" onClick={startPublishing} className="inline-flex min-h-12 flex-col items-center justify-center rounded-2xl bg-haven-red px-7 py-2 font-extrabold text-white shadow-lg transition-all hover:bg-red-700">
      <span className="inline-flex items-center gap-2">Préparer mon annonce <ChevronRight size={18} aria-hidden="true" /></span>
      <span className="text-xs font-semibold text-white/90">Publication gratuite</span>
    </button>
    <Link to="/simulateur-proprietaire" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-haven-navy/20 bg-white px-5 font-semibold text-haven-navy hover:bg-haven-sand">
      <Calculator size={18} aria-hidden="true" />Simuler mes revenus
    </Link>
    <a href="#earn-title" onClick={showExample} className="inline-flex min-h-12 items-center justify-center rounded-2xl px-5 font-semibold text-haven-ink underline underline-offset-4 hover:text-haven-red">
      Voir un exemple de versement
    </a>
  </div>;

  return (
    <div className="bg-haven-cream min-h-screen py-6 sm:py-10 px-4 sm:px-6 lg:px-8 sm:mt-4 animate-fade-in">
      <div className="max-w-5xl mx-auto space-y-6 sm:space-y-10">
        <div className={OWNER_HERO_PHOTO ? 'grid items-center gap-6 md:grid-cols-[1.1fr_1fr] md:gap-10' : 'max-w-3xl'}>
          <div>
            <h1 className="text-[1.75rem] sm:text-5xl font-heading font-normal text-haven-ink mb-3 sm:mb-5 leading-tight">
              Louez vos chambres aux dates qui vous conviennent.
            </h1>
            <p className="text-base sm:text-lg text-gray-700 max-w-2xl">
              0 % de commission propriétaire. Vous fixez vos prix et vos disponibilités. Le locataire paie les frais de service Haven.
            </p>
            {actions}
          </div>
          {OWNER_HERO_PHOTO && <img src={OWNER_HERO_PHOTO.src} alt={OWNER_HERO_PHOTO.alt} className="aspect-[4/3] w-full rounded-[1.75rem] object-cover shadow-premium" />}
        </div>

        {/* 1. What the owner earns, with the real computation (rate in force). */}
        <section className="bg-white rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 shadow-premium p-6 sm:p-10" aria-labelledby="earn-title">
          <h2 id="earn-title" tabIndex={-1} className="font-heading font-normal text-xl sm:text-2xl text-haven-ink focus:outline-none">Combien vous gagnez</h2>
          <p className="mt-2 text-base text-gray-700">Vous fixez le prix par nuit de chaque chambre et un forfait ménage par séjour, et vous recevez <strong className="text-haven-ink">100 % de ces montants</strong>. Les frais de service Haven sont payés par le locataire, en plus.</p>
          <div className="mt-6 rounded-2xl bg-haven-sand p-5 sm:p-6">
            <p className="text-sm font-bold text-gray-700">Exemple : une chambre à {example.nightly} € la nuit, un séjour de {example.nights} nuits</p>
            <dl className="mt-4 space-y-2 text-base">
              <div className="flex justify-between gap-4"><dt className="text-gray-700">{example.nights} nuits × {example.nightly} €</dt><dd className="whitespace-nowrap font-semibold text-haven-ink">{example.lodging} €</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-gray-700">Forfait ménage</dt><dd className="whitespace-nowrap font-semibold text-haven-ink">{example.cleaning} €</dd></div>
              <div className="flex justify-between gap-4 border-t border-gray-300 pt-3 text-lg"><dt className="font-bold text-haven-ink">Versé sur votre compte</dt><dd className="whitespace-nowrap font-bold text-haven-ink">{example.owner} €</dd></div>
              <div className="flex justify-between gap-4 text-sm text-gray-700"><dt>Payé par le locataire, dont {example.fee} € de frais de service</dt><dd className="whitespace-nowrap font-semibold">{example.tenant} €</dd></div>
            </dl>
            <p className="mt-4 text-sm text-gray-700">{example.nights} nuits à {example.nightly} € + {example.cleaning} € de ménage = {example.owner} € pour vous. Le locataire paie {example.tenant} €, dont {example.fee} € de frais de service.</p>
          </div>
        </section>

        {/* 2. Who does what. */}
        <section className="grid gap-4 sm:gap-6 md:grid-cols-2" aria-label="Qui fait quoi">
          {([['Haven', HAVEN_DOES, 'text-green-700'], ['Vous', YOU_DO, 'text-haven-ink']] as const).map(([title, items, tone]) => (
            <div key={title} className="bg-white rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 shadow-premium p-6 sm:p-8">
              <h2 className="font-heading font-normal text-lg sm:text-xl text-haven-ink">{title}</h2>
              <ul className="mt-4 space-y-3">
                {items.map(item => <li key={item} className="flex gap-2.5 text-base text-gray-700"><Check size={16} className={`${tone} shrink-0 mt-1`} aria-hidden="true" />{item}</li>)}
              </ul>
            </div>
          ))}
        </section>

        {/* 3. The questions owners ask. */}
        <section className="bg-white rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 shadow-premium p-6 sm:p-10" aria-labelledby="owner-questions">
          <h2 id="owner-questions" className="font-heading font-normal text-xl sm:text-2xl text-haven-ink">Vos questions</h2>
          <div className="mt-4 divide-y divide-gray-100">
            {QUESTIONS.map(({ q, a }) => (
              <details key={q} className="group py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-haven-ink">
                  {q}<ChevronRight size={18} className="shrink-0 text-gray-500 transition-transform group-open:rotate-90" aria-hidden="true" />
                </summary>
                <p className="pb-4 text-base leading-relaxed text-gray-700">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-base text-gray-700">Le fonctionnement complet, étape par étape : <Link to="/how-it-works?profil=proprietaire" className="inline-flex min-h-11 items-center font-semibold text-haven-red underline underline-offset-4">Comment ça marche</Link>.</p>
        </section>

        {/* 4. Standards, then publish. */}
        <section className="bg-white rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 shadow-premium p-6 sm:p-10" aria-labelledby="standards-title">
          <h2 id="standards-title" className="flex items-center gap-2 font-heading font-normal text-xl sm:text-2xl text-haven-ink"><ShieldCheck size={22} className="text-haven-red" aria-hidden="true" />Le cahier des charges</h2>
          <p className="mt-2 text-base text-gray-700">Chaque annonce est vérifiée par Haven avant sa mise en ligne. Votre logement doit notamment offrir :</p>
          <ul className="mt-4 space-y-3">
            {STANDARDS.map(item => <li key={item} className="flex gap-2.5 text-base text-gray-700"><Check size={16} className="text-haven-red shrink-0 mt-1" aria-hidden="true" />{item}</li>)}
          </ul>
        </section>

        <div className="bg-haven-navy rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-12 text-white shadow-premium text-center">
          <Home size={28} className="mx-auto text-white" aria-hidden="true" />
          <h2 className="mt-3 font-heading font-normal text-2xl sm:text-3xl">Prêt à louer vos chambres ?</h2>
          <p className="mt-3 text-base text-white/85 max-w-xl mx-auto">Publication gratuite, sans engagement : créez votre compte, décrivez votre logement, Haven vérifie l’annonce et la met en ligne.</p>
          <button type="button" onClick={startPublishing} className="mt-6 px-8 py-3 bg-haven-red text-white rounded-2xl hover:bg-red-700 transition-all shadow-lg inline-flex flex-col items-center">
            <span className="inline-flex items-center gap-2 font-extrabold">Préparer mon annonce <ChevronRight size={18} aria-hidden="true" /></span>
            <span className="text-xs font-semibold text-white/90">Publication gratuite</span>
          </button>
        </div>
      </div>
    </div>
  );
};
