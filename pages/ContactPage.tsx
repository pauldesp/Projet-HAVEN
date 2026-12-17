
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Send, CheckCircle2, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { apiService } from '../services/api';
import { CONTACT_SUBJECTS, prepareContactRequest } from '../services/contactRequest';
import { Link } from 'react-router-dom';
import { userFacingErrorMessage } from '../services/errorHandling';

/** Point 25: one help text tied to the chosen reason, instead of three blocks repeated for everyone. */
const SUBJECT_HELP: Record<string, React.ReactNode> = {
  'Avis sur le site': 'Dites-nous ce qui vous plaît ou ce qui vous gêne : chaque avis est lu par l’équipe Haven.',
  'Suggestion ou conseil': 'Une idée pour améliorer la plateforme ? Votre message est le bienvenu.',
  'Dysfonctionnement du site': 'Un bouton qui ne fonctionne pas, une erreur de connexion ou une page inaccessible ? Décrivez le dysfonctionnement du site.',
  'Réclamation sur le service Haven': 'Précisez la réservation concernée et ce que vous attendez de Haven. Un incident dans le logement se signale plutôt depuis votre séjour.',
  'Question générale': <>Une question générale sur Haven ? La réponse est peut-être déjà dans la <Link to="/help" className="font-semibold text-haven-red underline underline-offset-4">page d’aide</Link>.</>,
  'Partenariat': <>Vous êtes une école ou une entreprise ? Discutons de la manière dont nous pouvons collaborer. Voir aussi la page <Link to="/partners" className="font-semibold text-haven-red underline underline-offset-4">Écoles et entreprises</Link>.</>,
  'Autre demande': 'Décrivez votre demande : l’équipe Haven vous répond par e-mail.',
};
const TECHNICAL_SUBJECT = 'Dysfonctionnement du site';
const newRequestId = () => globalThis.crypto?.randomUUID?.() || `contact_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
const fieldClass = 'w-full px-4 py-3 text-base bg-gray-50 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-haven-red/20 focus:border-haven-red transition-all';

export const ContactPage: React.FC = () => {
  const [formData, setFormData] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [page, setPage] = useState('');
  // A signed-in member writes with their account address: the team recognises them and can answer in their Haven messages.
  const { currentUser } = useAuth();
  const accountEmail = currentUser?.role !== 'ADMIN' ? currentUser?.email || '' : '';
  useEffect(() => {
    if (!currentUser || !accountEmail) return;
    setFormData(previous => ({ ...previous, email: accountEmail,
      name: previous.name || `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim(),
      phone: previous.phone || currentUser.phone || '' }));
  }, [currentUser, accountEmail]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [failure, setFailure] = useState('');
  // Point 28: the same request id is kept until the request is received, so a retry never creates a second request.
  const requestId = useRef(newRequestId());
  const sending = useRef(false);

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setIsSubmitting(true);
    setFailure('');
    try {
      const technicalPage = formData.subject === TECHNICAL_SUBJECT && page.trim() ? `Page concernée : ${page.trim()}\n\n` : '';
      const request = prepareContactRequest({ ...formData, message: `${technicalPage}${formData.message}` }, requestId.current);
      await apiService.contactRequests.create(request);
      setIsSuccess(true);
      setFormData(previous => ({ name: '', email: accountEmail ? previous.email : '', phone: '', subject: '', message: '' }));
      setPage('');
      requestId.current = newRequestId();
    } catch (error) {
      console.error('Error sending contact request:', error);
      // Every field stays as typed.
      setFailure(error instanceof Error ? error.message : userFacingErrorMessage(error));
    } finally {
      sending.current = false;
      setIsSubmitting(false);
    }
  };
  const handleSubmit = (event: React.FormEvent) => { event.preventDefault(); void send(); };

  if (isSuccess) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-white rounded-3xl shadow-xl p-5 sm:p-8 text-center border border-haven-navy/5" role="status">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-700" aria-hidden="true" />
          </div>
          <h2 className="text-xl sm:text-2xl font-heading font-normal text-haven-ink mb-4">Votre demande a bien été reçue.</h2>
          <p className="text-base text-gray-700 mb-8">
            Votre message a bien été transmis à l’équipe Haven. Nous utiliserons les coordonnées indiquées pour vous répondre si nécessaire.
          </p>
          <button onClick={() => setIsSuccess(false)} className="w-full min-h-12 py-4 bg-haven-navy text-white rounded-2xl font-bold hover:bg-haven-navy/90 transition-colors">
            Envoyer un autre message
          </button>
        </motion.div>
      </div>
    );
  }

  const help = SUBJECT_HELP[formData.subject];
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-12">
        <div>
          <h1 className="text-[1.75rem] sm:text-4xl font-heading font-normal text-haven-ink mb-3 sm:mb-6">Contacter Haven</h1>
          <p className="text-base sm:text-lg text-gray-700">
            Un avis sur le site, une suggestion, un dysfonctionnement ou une réclamation sur notre service ? Écrivez à l’équipe Haven.
          </p>

          <div className="mt-6 hidden space-y-3 rounded-2xl border border-gray-200 bg-white p-6 lg:block">
            <StayHelp />
          </div>
        </div>

        <div className="bg-white rounded-3xl shadow-xl p-5 sm:p-8 border border-haven-navy/5">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="contact-subject" className="block text-sm font-bold text-haven-ink mb-2">Motif du contact</label>
              <select id="contact-subject" required value={formData.subject} onChange={(e) => setFormData({ ...formData, subject: e.target.value })} className={fieldClass}>
                <option value="">Sélectionnez un sujet</option>
                {CONTACT_SUBJECTS.map(subject => <option key={subject} value={subject}>{subject}</option>)}
              </select>
              {help && <p className="mt-2 rounded-xl bg-haven-sand px-4 py-3 text-sm leading-relaxed text-gray-800" aria-live="polite">{help}</p>}
            </div>

            {formData.subject === TECHNICAL_SUBJECT && <div>
              <label htmlFor="contact-page" className="block text-sm font-bold text-haven-ink mb-2">Sur quelle page étiez-vous ?</label>
              <input id="contact-page" type="text" maxLength={200} value={page} onChange={(e) => setPage(e.target.value)} className={fieldClass} placeholder="Par exemple : la fiche d’un logement, le paiement, Mon compte…" />
            </div>}

            <div>
              <label htmlFor="contact-message" className="block text-sm font-bold text-haven-ink mb-2">Message</label>
              <textarea id="contact-message" required rows={6} maxLength={9999} value={formData.message} onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                className={`${fieldClass} resize-none`} placeholder="Votre avis, votre suggestion ou votre demande à propos de Haven…" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label htmlFor="contact-name" className="block text-sm font-bold text-haven-ink mb-2">Nom complet</label>
                <input id="contact-name" type="text" maxLength={99} required autoComplete="name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={fieldClass} placeholder="Jean Dupont" />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-sm font-bold text-haven-ink mb-2">Email</label>
                <input id="contact-email" type="email" required autoComplete="email" value={formData.email} readOnly={Boolean(accountEmail)} onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className={`${fieldClass} ${accountEmail ? 'text-gray-600' : ''}`} placeholder="jean@exemple.fr" />
                {accountEmail && <p className="mt-1 text-sm text-gray-700">L’adresse de votre compte : nous pourrons aussi vous répondre dans vos messages Haven.</p>}
              </div>
            </div>

            <div>
              <label htmlFor="contact-phone" className="block text-sm font-bold text-haven-ink mb-2">Téléphone</label>
              <input id="contact-phone" type="tel" maxLength={19} required autoComplete="tel" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className={fieldClass} placeholder="06 12 34 56 78" />
            </div>

            {failure && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="font-semibold">Votre demande n’a pas été envoyée.</p>
              <p className="mt-1">{failure} Vos informations sont conservées.</p>
            </div>}

            <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}
              className="w-full min-h-12 py-4 bg-haven-red text-white rounded-2xl font-bold hover:bg-haven-red/90 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg">
              {isSubmitting ? <><span className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" aria-hidden="true" /><span className="sr-only">Envoi en cours…</span></>
                : failure ? <><RotateCcw className="w-5 h-5" aria-hidden="true" />Réessayer</>
                : <><Send className="w-5 h-5" aria-hidden="true" />Envoyer le message</>}
            </button>
          </form>
        </div>

        {/* On a phone, the stay link comes after the form. */}
        <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-6 lg:hidden">
          <StayHelp />
        </div>
      </div>
    </div>
  );
};

function StayHelp() {
  return <>
    <h2 className="font-bold text-haven-ink">Un problème pendant votre séjour ?</h2>
    <p className="text-base text-gray-700"><strong>Incident dans le logement :</strong> panne, fuite ou équipement à réparer sont transmis au propriétaire depuis votre séjour.</p>
    <p className="text-base text-gray-700"><strong>Intervention de Haven :</strong> conflit entre colocataires, ménage non fait à l’arrivée ou incident non résolu par le propriétaire passent par un signalement.</p>
    <Link to="/dashboard" className="inline-flex min-h-11 items-center text-base font-bold text-haven-red underline underline-offset-4">Accéder à mon espace et à mes séjours</Link>
  </>;
}
