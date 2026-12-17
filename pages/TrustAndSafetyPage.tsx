import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BadgeCheck, Ban, CreditCard, Flag, HomeIcon, KeyRound, Lock, MessageSquare, ShieldCheck, TriangleAlert } from 'lucide-react';

/** What Haven checks (point 24): only the controls the site really applies. */
const CHECKS = [
  { icon: BadgeCheck, title: 'Les membres', text: 'Identité et domicile contrôlés par l’équipe Haven avant toute réservation ou publication.' },
  { icon: HomeIcon, title: 'Les annonces', text: 'Chaque annonce est vérifiée avant sa mise en ligne, puis à nouveau dès que ses textes, ses photos ou son adresse changent.' },
  { icon: CreditCard, title: 'Les paiements', text: 'Paiement sécurisé par Stripe ; le virement vers le propriétaire n’est lancé qu’après l’état des lieux d’entrée.' },
];

/** The advice that prevents the most common rental frauds. */
const TIPS = [
  { icon: Ban, title: 'Ne payez jamais en dehors de Haven', text: 'Pas de virement, d’espèces ni d’acompte demandé par message : en dehors de Haven, vous perdez toutes nos protections.' },
  { icon: MessageSquare, title: 'Échangez par la messagerie Haven', text: 'Méfiez-vous de qui vous demande de poursuivre la conversation par e-mail ou par téléphone avant de réserver.' },
  { icon: TriangleAlert, title: 'Méfiez-vous des offres trop belles', text: 'Un prix très bas, une urgence pressante ou un propriétaire « à l’étranger » sont des signaux d’alerte.' },
  { icon: KeyRound, title: 'Gardez vos accès pour vous', text: 'Ne transmettez jamais vos codes, vos clés ni vos identifiants Haven, même à un colocataire.' },
];

const STEPS = [
  { title: 'Signalez', text: 'Depuis « Mes séjours » pour un problème pendant un séjour, ou avec le bouton « Signaler cette annonce » (le drapeau) sur une fiche logement.' },
  { title: 'Le propriétaire est prévenu', text: 'Il doit vous répondre rapidement et régler la situation.' },
  { title: 'Haven intervient', text: 'Si rien n’est réglé ou si c’est grave : solution, remboursement, annulation, suspension d’une annonce ou d’un compte.' },
];

export const TrustAndSafetyPage: React.FC = () => (
  <div className="bg-haven-cream min-h-screen py-6 sm:py-10 px-4 sm:px-6 lg:px-8 sm:mt-4 animate-fade-in">
    <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
      <div className="text-center">
        <h1 className="text-[1.75rem] sm:text-5xl font-heading font-normal text-haven-ink mb-3 sm:mb-5 leading-tight">Votre sécurité, avant tout</h1>
        <p className="text-base sm:text-lg text-gray-700 max-w-2xl mx-auto">Ce que Haven fait pour vous protéger, les bons réflexes à garder, et que faire si quelque chose ne va pas.</p>
      </div>

      {/* Point 24: the reporting actions first, each leading to where the report is made. */}
      <section className="rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 bg-white p-6 sm:p-10 shadow-premium" aria-labelledby="problem-title">
        <h2 id="problem-title" className="flex items-center gap-2 font-heading text-xl sm:text-2xl font-normal text-haven-ink"><Flag size={22} className="text-haven-red" aria-hidden="true" />En cas de problème</h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Link to="/dashboard" className="flex min-h-11 items-start gap-3 rounded-2xl bg-haven-navy p-5 text-white hover:bg-haven-navy-deep">
            <span><span className="block font-bold">Un problème pendant votre séjour</span><span className="mt-1 block text-base text-white/85">Ouvrez « Mes séjours », choisissez le séjour concerné puis « Incident / signalement ».</span></span>
            <ArrowRight size={18} className="mt-1 shrink-0" aria-hidden="true" />
          </Link>
          <Link to="/search" className="flex min-h-11 items-start gap-3 rounded-2xl border border-gray-200 bg-white p-5 text-haven-ink hover:border-haven-navy/40">
            <span><span className="block font-bold">Une annonce suspecte</span><span className="mt-1 block text-base text-gray-700">Ouvrez la fiche du logement et touchez « Signaler cette annonce » (le drapeau), en haut de la fiche.</span></span>
            <ArrowRight size={18} className="mt-1 shrink-0" aria-hidden="true" />
          </Link>
        </div>
        <ol className="mt-8 grid gap-6 sm:grid-cols-3">
          {STEPS.map(({ title, text }, index) => (
            <li key={title}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-haven-navy text-sm font-bold text-white">{index + 1}</span>
              <p className="mt-3 font-heading text-lg font-normal text-haven-ink">{title}</p>
              <p className="mt-1 text-base leading-relaxed text-gray-700">{text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-base text-gray-700">Une question qui ne concerne pas un séjour ? <Link to="/contact" className="font-semibold text-haven-red underline underline-offset-4">Contactez l’équipe Haven</Link>.</p>
      </section>

      <section aria-labelledby="checks-title">
        <h2 id="checks-title" className="mb-4 font-heading text-xl sm:text-2xl font-normal text-haven-ink">Ce que Haven vérifie</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {CHECKS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-card sm:flex-col sm:gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700"><Icon size={22} aria-hidden="true" /></div>
              <div><h3 className="font-bold text-haven-ink">{title}</h3><p className="mt-1 text-base leading-relaxed text-gray-700">{text}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[1.75rem] sm:rounded-[2rem] border border-gray-100 bg-white p-6 sm:p-10 shadow-premium" aria-labelledby="tips-title">
        <h2 id="tips-title" className="flex items-center gap-2 font-heading text-xl sm:text-2xl font-normal text-haven-ink"><AlertTriangle size={22} className="text-haven-red" aria-hidden="true" />Évitez les arnaques</h2>
        <ul className="mt-5 grid gap-5 sm:grid-cols-2">
          {TIPS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon size={20} className="mt-0.5 shrink-0 text-haven-red" aria-hidden="true" />
              <div><p className="font-bold text-haven-ink">{title}</p><p className="mt-1 text-base leading-relaxed text-gray-700">{text}</p></div>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4 rounded-[1.75rem] sm:rounded-[2rem] bg-haven-navy p-6 sm:p-8 text-white sm:flex-row sm:items-center" aria-labelledby="data-title">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10"><Lock size={22} aria-hidden="true" /></div>
        <div>
          <h2 id="data-title" className="flex items-center gap-2 font-heading text-lg font-normal"><ShieldCheck size={18} className="text-white" aria-hidden="true" />Vos données sont protégées</h2>
          <p className="mt-1 text-base leading-relaxed text-white/85">Vos justificatifs ne sont visibles que par vous et l’équipe Haven, jamais sur votre profil public. Haven ne vend aucune donnée. Téléchargez vos données ou supprimez votre compte à tout moment depuis « Mon compte ».</p>
        </div>
      </section>
    </div>
  </div>
);
