import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatEuros } from '../services/money';
import { type RewardValue } from '../services/sponsorship';

/**
 * Explanation pages of the referral and introducer programmes (Paul, 17-18 December 2026), linked from the footer and
 * from « Recommander Haven ». Kept short on purpose: everyone knows the principle. The amounts in force come from the server.
 */
type PublicTerms = { tenant: RewardValue; sponsor: RewardValue; campaignEndsAt: string | null; introducer: { ratePercent: number; durationMonths: number }; validityMonths: number };

function useTerms() {
  const [terms, setTerms] = useState<PublicTerms | null>(null);
  useEffect(() => { void fetch('/api/sponsorship/terms').then(response => response.ok ? response.json() : null).then(setTerms).catch(() => undefined); }, []);
  return terms;
}
const amount = (reward: RewardValue) => reward.kind === 'PERCENT' ? `${reward.value.toLocaleString('fr-FR')} %` : reward.value % 100 ? formatEuros(reward.value / 100) : `${(reward.value / 100).toLocaleString('fr-FR')} €`;
const unit = (reward: RewardValue) => reward.kind === 'PERCENT' ? 'des frais Haven' : 'sur les frais Haven';

function Figure({ tag, big, small, text, tone }: { tag: string; big: string; small?: string; text: string; tone: 'red' | 'navy' }) {
  return <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-soft">
    <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${tone === 'red' ? 'bg-haven-blush text-haven-red' : 'bg-haven-navy/5 text-haven-navy'}`}>{tag}</span>
    <p className={`mt-2 font-heading text-4xl ${tone === 'red' ? 'text-haven-red' : 'text-haven-navy'}`}>{big}{small && <span className="ml-2 font-body text-base text-gray-700">{small}</span>}</p>
    <p className="mt-1 text-base text-gray-700">{text}</p>
  </div>;
}

function Layout({ title, principle, figures, to, label, note }: { title: string; principle: string; figures: React.ReactNode; to: string; label: string; note: string }) {
  const { currentUser } = useAuth();
  return <div className="min-h-screen bg-haven-cream px-4 py-6 sm:py-10">
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="font-heading text-[1.75rem] font-normal leading-tight text-haven-ink sm:text-4xl">{title}</h1>
        <p className="mt-3 text-base text-gray-700 sm:text-lg">{principle}</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">{figures}</div>
      <p className="text-sm text-gray-600">{note}</p>
      <Link to={currentUser ? to : `/login?redirect=${encodeURIComponent(to)}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-haven-red px-6 font-bold text-white hover:bg-haven-red/90">{currentUser ? label : 'Me connecter pour obtenir mon code'}<ArrowRight size={18} aria-hidden="true" /></Link>
    </div>
  </div>;
}

export const ReferralPage: React.FC = () => {
  const terms = useTerms();
  return <Layout
    title="Le parrainage"
    principle="Invitez une personne qui cherche une chambre : vous êtes récompensés tous les deux."
    figures={terms ? <>
      <Figure tag="Pour vous" tone="red" big={amount(terms.sponsor)} small={unit(terms.sponsor)} text="sur une prochaine location, dès que votre filleul est arrivé." />
      <Figure tag="Pour votre filleul" tone="navy" big={amount(terms.tenant)} small={unit(terms.tenant)} text="sur une prochaine réservation." />
    </> : null}
    note={`Pour les nouveaux clients, qui créent leur compte avec votre lien ou votre code. Réduction valable ${terms?.validityMonths ?? 12} mois, sur une réservation dont les frais de service Haven atteignent au moins son montant.`}
    to="/recommandations/parrainage" label="Parrainer un proche" />;
};

export const IntroducerPage: React.FC = () => {
  const terms = useTerms();
  return <Layout
    title="L’apport d’affaires"
    principle="Recommandez Haven à un propriétaire : vous touchez une part des frais Haven sur ses locations."
    figures={terms ? <>
      <Figure tag="Pour vous" tone="red" big={`${terms.introducer.ratePercent.toLocaleString('fr-FR')} %`} small="des frais Haven" text={`sur chacune de ses locations, pendant ${terms.introducer.durationMonths} mois, versés par virement.`} />
      <Figure tag="Pour le propriétaire" tone="navy" big="0 %" small="de commission" text="et une publication gratuite." />
    </> : null}
    note="Pour les nouveaux propriétaires, qui créent leur compte avec votre lien ou votre code. Les sommes perçues peuvent devoir être déclarées."
    to="/recommandations/apport" label="Recommander un propriétaire" />;
};
