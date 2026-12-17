import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarDays, CreditCard, MapPin, Repeat2, ShieldCheck } from 'lucide-react';
import { recurringExample } from '../services/recurringExample';
import { HOME_RECURRING_STATE } from '../services/homeSearchDraft';

const steps = [
  { Icon: CalendarDays, title: 'Indiquez tous vos séjours', text: 'Choisissez votre ville, puis les dates de votre premier séjour, du deuxième et des suivants. Quelques jours chaque semaine ou des semaines espacées : vous construisez votre propre planning.' },
  { Icon: MapPin, title: 'Comparez les logements', text: 'Repérez les dates disponibles sur chaque annonce. Un logement peut correspondre à une partie de votre planning ; lorsqu’une autre solution existe à proximité pour compléter, Haven vous la propose.' },
  { Icon: ShieldCheck, title: 'Réservez en une fois', text: 'Vérifiez les dates, la chambre, le prix et les conditions avant de vous engager. La réservation est immédiate : vous payez le premier séjour, les suivants sont prélevés automatiquement.' },
];

const euros = (value: number) => `${value.toLocaleString('fr-FR')} €`;

export function RecurringBookingGuide() {
  const example = recurringExample();
  return <div className="mx-auto max-w-5xl px-5 py-4 pb-16 sm:px-8 sm:py-6">
    <Link to="/" className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 hover:text-haven-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"><ArrowLeft size={16} />Retour à la recherche</Link>

    <section className="mt-5 rounded-3xl bg-haven-navy px-6 py-9 text-white sm:p-12">
      <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-white/75"><Repeat2 size={16} />LA RÉSERVATION RÉCURRENTE</span>
      <h1 className="mt-4 max-w-2xl font-heading text-2xl font-normal leading-tight sm:text-5xl">Vous revenez souvent&nbsp;?<br />Préparez tous vos séjours.</h1>
      <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/85">Semaines de cours, alternance ou déplacements réguliers : retrouvez une chambre en colocation qui s’adapte à votre planning.</p>
      <p className="mt-5 text-sm leading-relaxed text-white/70">Pas besoin de revenir chaque semaine : choisissez seulement les périodes dont vous avez besoin.</p>
    </section>

    <section className="mt-10" aria-labelledby="recurring-steps">
      <h2 id="recurring-steps" className="font-heading text-2xl font-normal">Comment ça marche ?</h2>
      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {steps.map(({ Icon, title, text }, index) => <li key={title} className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between text-haven-red"><Icon size={23} aria-hidden="true" /><span className="text-sm font-semibold text-gray-600">0{index + 1}</span></div>
          <h3 className="mt-5 font-heading text-lg font-normal">{title}</h3>
          <p className="mt-2 text-base leading-relaxed text-gray-700">{text}</p>
        </li>)}
      </ol>
    </section>

    <section className="mt-8 rounded-3xl border border-gray-200 bg-white p-6 sm:p-8" aria-labelledby="recurring-payment">
      <h2 id="recurring-payment" className="flex items-center gap-3 font-heading text-2xl font-normal"><CreditCard size={24} className="shrink-0 text-haven-red" />Un budget clair, séjour par séjour</h2>
      <p className="mt-4 text-base leading-relaxed text-gray-700">Les annonces affichent d’abord le prix moyen par nuit, frais inclus, puis le montant du premier séjour, le total des séjours disponibles et le montant des suivants. Le détail à confirmer est présenté avant chaque paiement.</p>
      {/* Point 20: what is paid now and what comes later, on a fictitious example computed with the site's real schedule. */}
      <div className="mt-5" aria-labelledby="recurring-example-title">
        <p id="recurring-example-title" className="text-base font-bold text-haven-ink">Exemple fictif : trois séjours réservés le {example.bookedOn}</p>
        <p className="mt-1 text-sm text-gray-700">Montants et dates inventés pour l’illustration. Vos montants et vos dates réels s’affichent sur l’annonce avant de payer.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-haven-navy/15 bg-white p-4">
            <p className="text-sm font-bold text-haven-navy">À payer maintenant · {euros(example.dueNow)}</p>
            <ul className="mt-2 space-y-1 text-base text-gray-800">
              {example.now.map(item => <li key={item.label} className="flex justify-between gap-3"><span>{item.label}</span><span className="font-semibold">{euros(item.amount)}</span></li>)}
            </ul>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="text-sm font-bold text-haven-ink">Débits à venir · {euros(example.dueLater)}</p>
            <ul className="mt-2 space-y-1 text-base text-gray-800">
              {example.later.map(item => <li key={item.label} className="flex justify-between gap-3"><span>{item.label}<span className="block text-sm text-gray-700">prélevé le {item.date}</span></span><span className="font-semibold">{euros(item.amount)}</span></li>)}
            </ul>
          </div>
        </div>
        <p className="mt-3 text-base leading-relaxed text-gray-700">Le séjour 2 commence moins d’un mois après la réservation : il est débité tout de suite, en même temps que le premier. De la même façon, si un séjour suivant commence dans moins d’un mois, un autre débit peut suivre immédiatement.</p>
      </div>
      <div className="mt-5 rounded-2xl bg-haven-cream p-5 text-base leading-relaxed">
        <h3 className="font-bold">Comment se passent les paiements</h3>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-gray-700">
          <li>Vous réservez tous vos séjours en une fois : les dates sont bloquées et chaque prix est fixé le jour de la réservation.</li>
          <li>Le premier séjour est payé à la réservation. Votre carte est alors enregistrée de façon sécurisée par Stripe, et vous autorisez expressément les prélèvements suivants.</li>
          <li>Chaque séjour suivant est prélevé automatiquement un mois avant son arrivée, ou juste après votre réservation si l’arrivée est à moins d’un mois. Vous recevez un rappel par e-mail 3 jours avant.</li>
          <li>Si un prélèvement échoue, vous êtes prévenu par e-mail et vous avez 5 jours pour payer ce séjour depuis votre espace. Une nouvelle tentative a lieu entre-temps. Sans paiement, seul ce séjour est annulé et ses dates sont libérées.</li>
          <li>Vous pouvez aussi payer un séjour à l’avance depuis votre espace, par exemple si votre carte change.</li>
        </ul>
      </div>
      <h3 className="mt-6 font-bold">Quels moyens de paiement ?</h3>
      <p className="mt-2 text-base leading-relaxed text-gray-700">Le paiement se fait par carte bancaire sur la page sécurisée Stripe. Les moyens de paiement effectivement disponibles s’affichent au moment de payer. Aucune réservation n’est créée par une simple recherche.</p>
    </section>

    <section className="mt-10" aria-labelledby="recurring-questions">
      <h2 id="recurring-questions" className="font-heading text-2xl font-normal">Et si mon planning change ?</h2>
      <div className="mt-5 divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-5 sm:px-7">
        {[
          { question: 'Puis-je annuler un séjour ?', answer: <><p>Les conditions et le remboursement éventuel se vérifient pour chaque réservation. Pour un séjour confirmé, les règles actuellement appliquées par Haven sont :</p><ul className="mt-3 list-disc space-y-2 pl-5"><li>Plus de 14 jours avant l’arrivée : remboursement intégral, frais de service compris.</li><li>De 14 à 8 jours avant : 50 % de l’hébergement et du ménage remboursés, frais de service conservés.</li><li>Moins de 8 jours avant, ou non-présentation : aucun remboursement.</li></ul><p className="mt-3">Dans une série, chaque séjour s’annule séparément et suit ces règles selon sa propre date d’arrivée. Un séjour pas encore prélevé s’annule sans frais. Vérifiez le montant proposé avant de confirmer une annulation.</p></> },
          { question: 'Puis-je modifier mes dates ?', answer: <p>Avant de réserver, ajoutez, retirez ou modifiez librement vos séjours dans la recherche. Après réservation, une modification dépend des disponibilités et de l’accord du propriétaire ; elle peut changer le prix. Contactez le propriétaire via la messagerie ou l’équipe Haven avant d’annuler pour réserver d’autres dates. La modification automatique d’une réservation n’est pas encore disponible.</p> },
          { question: 'Est-ce que je garde la même chambre ?', answer: <p>Quand c’est possible, l’annonce indique « Même chambre possible ». Cela reste à vérifier pour la chambre choisie avant de confirmer chaque séjour. Si une chambre différente est nécessaire, l’information apparaît dans les résultats. Vous pouvez aussi compléter les dates manquantes dans un autre logement disponible.</p> },
          { question: 'Puis-je rester le week-end ou ajouter une période ?', answer: <p>Oui, vous pouvez rechercher un séjour qui inclut le week-end, ou ajouter une nouvelle période à votre planning. La réservation dépend des disponibilités et de la durée minimale fixée par le propriétaire. Le prix proposé est celui des dates sélectionnées : aucune réduction récurrente ou week-end n’est automatique à ce jour.</p> },
          { question: 'Toutes mes dates sont-elles bloquées dès la recherche ?', answer: <p>Non. La recherche compare les disponibilités sans bloquer de chambre. Avec « Réserver mes séjours », toutes les dates disponibles sont réservées ensemble et restent bloquées dès que le premier séjour est payé. Sans ce paiement, elles sont libérées. Le statut de chaque séjour apparaît dans votre espace.</p> },
        ].map(({ question, answer }) => <details key={question} className="group py-2">
          <summary className="cursor-pointer py-4 text-base font-semibold leading-relaxed focus-visible:outline focus-visible:outline-2 focus-visible:outline-haven-red">{question}</summary>
          <div className="pb-5 text-base leading-relaxed text-gray-700">{answer}</div>
        </details>)}
      </div>
    </section>

    <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl bg-white p-6 sm:flex-row sm:items-center">
      <div><p className="font-bold">Un doute sur votre planning ?</p><Link to="/contact" className="mt-1 inline-flex min-h-[44px] items-center text-sm text-haven-red underline underline-offset-4">Contacter l’équipe Haven</Link></div>
      {/* Point 21: back to the home search, Récurrence selected, with what was already typed. */}
      <Link to="/" state={HOME_RECURRING_STATE} className="inline-flex min-h-[48px] items-center justify-center gap-3 rounded-xl bg-haven-navy px-5 py-3 text-sm font-semibold text-white hover:bg-haven-red">Préparer mes séjours<ArrowRight size={17} aria-hidden="true" /></Link>
    </div>
  </div>;
}
