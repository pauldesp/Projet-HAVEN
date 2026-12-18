import type { RewardValue } from './sponsorship';

/**
 * Invitation messages (Paul, 18 December 2026), sent from the member's phone through the share sheet, like a bank's
 * referral message: written in the member's own voice (tutoiement, between friends), the link inside the text, and the
 * amount in force.
 */
const rewardText = (reward: RewardValue) => reward.kind === 'PERCENT'
  ? `${reward.value.toLocaleString('fr-FR')} % de réduction sur les frais de service`
  : `${(reward.value / 100).toLocaleString('fr-FR', { minimumFractionDigits: reward.value % 100 ? 2 : 0, maximumFractionDigits: 2 })} € de réduction`;

export function referralInvitation(link: string, tenantReward: RewardValue) {
  return [
    'Salut,',
    'Haven, tu connais ? On y trouve des chambres meublées en colocation, à réserver pour quelques nuits ou plusieurs semaines, avec des logements et des membres vérifiés.',
    `Crée ton compte avec mon lien : tu auras ${rewardText(tenantReward)} sur une prochaine réservation, et j’aurai moi aussi une réduction une fois ton premier séjour commencé.`,
    `Clique sur ce lien : ${link}\nMon code de parrainage sera automatiquement prérempli à la création de ton compte.`,
    'À très vite !',
  ].join('\n\n');
}

export function introducerInvitation(link: string) {
  return [
    'Salut,',
    'Tu as des chambres à louer ? Je te recommande Haven, la plateforme de colocation flexible : des locataires vérifiés, qui paient en ligne dès la réservation.',
    'La publication est gratuite et il n’y a aucune commission pour le propriétaire : tu fixes tes prix et tes disponibilités, ce sont les locataires qui paient les frais de service.',
    `Crée ton compte avec ce lien : ${link}\nMon code sera automatiquement prérempli à ton inscription.`,
    'À très vite !',
  ].join('\n\n');
}
