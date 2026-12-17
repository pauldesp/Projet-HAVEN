import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeEuro, CalendarClock, Gift, Handshake, KeyRound, Share2, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { describeReward, type RewardValue } from '../services/sponsorship';

/**
 * Explanation pages of the referral and introducer programmes (Paul, 17 December 2026), linked from the footer.
 * The amounts shown are the ones in force, read from the server.
 */
type PublicTerms = { tenant: RewardValue; sponsor: RewardValue; campaignEndsAt: string | null; introducer: { ratePercent: number; durationMonths: number }; validityMonths: number; thresholdCents: number };

function useTerms() {
  const [terms, setTerms] = useState<PublicTerms | null>(null);
  useEffect(() => { void fetch('/api/sponsorship/terms').then(response => response.ok ? response.json() : null).then(setTerms).catch(() => undefined); }, []);
  return terms;
}
const dateFr = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Steps({ steps }: { steps: { Icon: React.ElementType; title: string; text: string }[] }) {
  return <ol className="grid gap-3 sm:grid-cols-3">
    {steps.map(({ Icon, title, text }, index) => <li key={title} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between text-haven-red"><Icon size={22} aria-hidden="true" /><span className="text-sm font-semibold text-gray-600">Étape {index + 1}</span></div>
      <h3 className="mt-3 font-heading text-lg font-normal text-haven-ink">{title}</h3>
      <p className="mt-1 text-base leading-relaxed text-gray-700">{text}</p>
    </li>)}
  </ol>;
}

function Cta({ section, label }: { section: 'parrainage' | 'apporteur'; label: string }) {
  const { currentUser } = useAuth();
  return currentUser
    ? <Link to={`/account?section=${section}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-haven-red px-6 font-bold text-white hover:bg-haven-red/90">{label}<ArrowRight size={18} aria-hidden="true" /></Link>
    : <Link to={`/login?redirect=${encodeURIComponent(`/account?section=${section}`)}`} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-haven-red px-6 font-bold text-white hover:bg-haven-red/90">Me connecter pour obtenir mon code<ArrowRight size={18} aria-hidden="true" /></Link>;
}

export const ReferralPage: React.FC = () => {
  const terms = useTerms();
  return <div className="min-h-screen bg-haven-cream px-4 py-6 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="max-w-3xl">
        <h1 className="font-heading text-[1.75rem] font-normal leading-tight text-haven-ink sm:text-5xl">Parrainez un proche, vous êtes récompensés tous les deux</h1>
        <p className="mt-4 text-base text-gray-700 sm:text-lg">Partagez votre code avec une personne qui cherche une chambre. Elle bénéficie d’une réduction sur sa première réservation, et vous d’une réduction sur votre prochaine location, dès qu’elle est arrivée dans son logement.</p>
        {terms && <p className="mt-4 rounded-2xl bg-white p-4 text-base text-haven-ink shadow-card">
          <Gift size={18} className="mr-2 inline text-haven-red" aria-hidden="true" />
          Aujourd’hui : <strong>{describeReward(terms.tenant)}</strong> pour votre filleul, <strong>{describeReward(terms.sponsor)}</strong> pour vous{terms.campaignEndsAt ? `, jusqu’au ${dateFr(terms.campaignEndsAt)}` : ''}.
        </p>}
        <div className="mt-6"><Cta section="parrainage" label="Voir mon code de parrainage" /></div>
        <p className="mt-4 text-base text-gray-700">Vous connaissez plutôt quelqu’un qui a des chambres à louer ? C’est l’<Link to="/apporteur" className="font-semibold text-haven-red underline underline-offset-4">espace apporteur</Link> : vous touchez alors une part des frais Haven sur ses locations.</p>
      </header>
      <section aria-labelledby="referral-steps"><h2 id="referral-steps" className="mb-4 font-heading text-2xl font-normal text-haven-ink">Comment ça marche</h2>
        <Steps steps={[
          { Icon: Share2, title: 'Partagez votre code', text: 'Votre code et votre lien d’invitation se trouvent dans « Mon compte ». Envoyez-les à une personne qui n’a pas encore de compte Haven.' },
          { Icon: UserPlus, title: 'Votre filleul s’inscrit', text: 'Il crée son compte avec votre lien d’invitation, ou saisit votre code dans le formulaire d’inscription. À sa première réservation, la réduction s’applique d’elle-même.' },
          { Icon: KeyRound, title: 'Il arrive, vous êtes récompensé', text: `Dès son état des lieux d’entrée, votre réduction est disponible pour une prochaine location, pendant ${terms?.validityMonths ?? 12} mois.` },
        ]} />
      </section>
      <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-premium sm:p-8" aria-labelledby="referral-rules">
        <h2 id="referral-rules" className="font-heading text-2xl font-normal text-haven-ink">Bon à savoir</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-base leading-relaxed text-gray-700">
          <li>Le parrainage est réservé aux nouveaux clients : le code s’enregistre uniquement à la création du compte. Une personne qui a déjà un compte Haven ne peut pas être parrainée, et on ne peut pas se parrainer soi-même.</li>
          <li>Les réductions portent sur les frais de service Haven : le prix des nuits et du ménage revient toujours en entier au propriétaire.</li>
          <li>Un seul avantage par réservation : la réduction de parrainage ou un code promo. Vos récompenses s’ajoutent automatiquement.</li>
          <li>Le montant retenu pour votre filleul est celui en vigueur le jour où il enregistre votre code. Si la réservation est annulée avant l’arrivée, aucune récompense n’est versée au parrain.</li>
          <li>Vos récompenses se cumulent ; chacune reste valable {terms?.validityMonths ?? 12} mois.</li>
        </ul>
      </section>
    </div>
  </div>;
};

export const IntroducerPage: React.FC = () => {
  const terms = useTerms();
  const rate = terms ? `${terms.introducer.ratePercent.toLocaleString('fr-FR')} %` : '';
  const months = terms?.introducer.durationMonths;
  return <div className="min-h-screen bg-haven-cream px-4 py-6 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="max-w-3xl">
        <h1 className="font-heading text-[1.75rem] font-normal leading-tight text-haven-ink sm:text-5xl">Recommandez Haven à un propriétaire, touchez une part des frais</h1>
        <p className="mt-4 text-base text-gray-700 sm:text-lg">Vous connaissez quelqu’un qui a des chambres à louer ? Donnez-lui votre code apporteur. Pendant une durée limitée, vous recevez une part des frais de service gardés par Haven sur chacune de ses locations.</p>
        {terms && <p className="mt-4 rounded-2xl bg-white p-4 text-base text-haven-ink shadow-card">
          <BadgeEuro size={18} className="mr-2 inline text-haven-red" aria-hidden="true" />
          Aujourd’hui : <strong>{rate} des frais Haven</strong> de chaque séjour, pendant <strong>{months} mois</strong> à partir de la première réservation payée du propriétaire.
        </p>}
        <div className="mt-6"><Cta section="apporteur" label="Voir mon code apporteur" /></div>
        <p className="mt-4 text-base text-gray-700">Vous connaissez plutôt quelqu’un qui cherche une chambre ? C’est le <Link to="/parrainage" className="font-semibold text-haven-red underline underline-offset-4">parrainage</Link> : vous avez chacun une réduction sur Haven.</p>
      </header>
      <section aria-labelledby="introducer-steps"><h2 id="introducer-steps" className="mb-4 font-heading text-2xl font-normal text-haven-ink">Comment ça marche</h2>
        <Steps steps={[
          { Icon: Handshake, title: 'Donnez votre code', text: 'Votre code apporteur et votre lien d’invitation se trouvent dans « Mon compte ». Transmettez-les aux propriétaires qui n’ont pas encore de compte Haven.' },
          { Icon: UserPlus, title: 'Le propriétaire s’inscrit', text: 'Il crée son compte avec votre lien d’invitation, ou saisit votre code dans le formulaire d’inscription, puis publie ses chambres.' },
          { Icon: CalendarClock, title: 'Vous êtes rémunéré', text: 'Après l’arrivée de chaque locataire, votre part est calculée. Haven vous verse le total par virement, chaque mois.' },
        ]} />
      </section>
      <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-premium sm:p-8" aria-labelledby="introducer-rules">
        <h2 id="introducer-rules" className="font-heading text-2xl font-normal text-haven-ink">Bon à savoir</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-base leading-relaxed text-gray-700">
          <li>Votre part est calculée sur les frais de service réellement gardés par Haven, une fois le locataire arrivé : un séjour annulé ou remboursé ne rapporte rien, ou moins.</li>
          <li>Le taux et la durée sont ceux en vigueur le jour où le propriétaire enregistre votre code ; ils ne changent plus ensuite pour lui.</li>
          <li>Le versement se fait par virement dès que vos gains atteignent {terms ? `${(terms.thresholdCents / 100).toLocaleString('fr-FR')} €` : '50 €'}. Haven vous demande alors vos coordonnées bancaires et votre statut (particulier ou professionnel).</li>
          <li>Les sommes perçues peuvent devoir être déclarées : renseignez-vous sur votre situation fiscale.</li>
          <li>Réservé aux nouveaux propriétaires : le code s’enregistre uniquement à la création du compte. Un propriétaire qui a déjà un compte Haven ne peut pas être apporté.</li>
          <li>On ne peut pas s’apporter soi-même, ni gagner sur ses propres séjours.</li>
        </ul>
      </section>
    </div>
  </div>;
};
