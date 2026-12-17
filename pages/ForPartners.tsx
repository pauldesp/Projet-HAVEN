import React, { useRef, useState } from 'react';
import { Building2, GraduationCap, ArrowRight, Check, CheckCircle2, RotateCcw } from 'lucide-react';
import { apiService } from '../services/api';
import { prepareContactRequest } from '../services/contactRequest';

export const ForPartners: React.FC = () => {
  const [formData, setFormData] = useState({
    name: '',
    organization: '',
    orgType: 'SCHOOL',
    email: '',
    phone: '',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Point 28: confirmation only once the request is received; on failure every field stays and "Réessayer" sends it again.
  const [isSuccess, setIsSuccess] = useState(false);
  const [failure, setFailure] = useState('');
  const [missing, setMissing] = useState(false);
  const newId = () => globalThis.crypto?.randomUUID?.() || `contact_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  // Same id until received: a retry never creates a second request in the Contacts tab.
  const requestId = useRef(newId());
  const sending = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    // A missing field is not a failed sending: the button keeps its label.
    const incomplete = !formData.name || !formData.email || !formData.phone || !formData.message;
    setMissing(incomplete);
    if (incomplete) return;
    setFailure('');
    sending.current = true;
    setIsSubmitting(true);
    try {
      // Sent like any contact request: it appears in the back office, Contacts tab.
      const type = { SCHOOL: 'Université / grande école', COMPANY: 'Entreprise / cabinet RH', ASSOCIATION: 'Association / autre' }[formData.orgType] || 'Autre';
      const request = prepareContactRequest({
        name: formData.name, email: formData.email, phone: formData.phone, subject: 'Partenariat',
        message: `Organisme : ${formData.organization || 'non précisé'} (${type})\n\n${formData.message}`,
      }, requestId.current);
      await apiService.contactRequests.create(request);
      setIsSuccess(true);
      setFormData({ name: '', organization: '', orgType: 'SCHOOL', email: '', phone: '', message: '' });
      requestId.current = newId();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'La demande n’a pas pu être envoyée.');
    } finally {
      sending.current = false;
      setIsSubmitting(false);
    }
  };


  return (
    <div className="bg-haven-cream min-h-screen py-6 sm:py-10 px-4 sm:px-6 lg:px-8 sm:mt-4 animate-fade-in">
      <div className="max-w-5xl mx-auto">
        {/* Hero */}
        <div className="text-center mb-8 sm:mb-14">
          <span className="px-4 py-1.5 bg-haven-navy/5 text-haven-ink rounded-full text-xs font-bold">
            Écoles et entreprises
          </span>
          <h1 className="text-[1.75rem] sm:text-5xl font-heading font-normal text-haven-ink mt-3 sm:mt-4 mb-3 sm:mb-6 leading-tight">
            Un logement pour chaque stage, <br className="hidden sm:inline" />alternance ou mission
          </h1>
          <p className="text-sm sm:text-lg text-gray-500 max-w-2xl mx-auto">
            Vos étudiants ou collaborateurs arrivent pour quelques semaines, un semestre ou des périodes en alternance ? Haven leur propose des chambres meublées en colocation, vérifiées, pour la durée exacte de leur présence.
          </p>
        </div>

        {/* For whom: three plain benefits each. */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-8 sm:mb-14">
          {([
            { Icon: GraduationCap, tone: 'bg-haven-navy/5 text-haven-navy', check: 'text-haven-navy', title: 'Écoles et universités', who: 'Services logement, relations internationales, bureaux des élèves',
              items: ['Une chambre pour un semestre, un stage ou un échange', 'Plusieurs périodes réservées en une fois pour les alternants', 'Pas de garant : chaque séjour est payé à la réservation'] },
            { Icon: Building2, tone: 'bg-haven-red/5 text-haven-red', check: 'text-haven-red', title: 'Entreprises', who: 'Ressources humaines, intégration, mobilité',
              items: ['Une chambre prête à vivre dès le premier jour', 'Des séjours de quelques nuits à plusieurs mois', 'Un prix tout compris, connu à l’avance'] },
          ]).map(({ Icon, tone, check, title, who, items }) => (
            <div key={title} className="bg-white rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-8 border border-gray-100 shadow-premium">
              <div className={`w-12 h-12 ${tone} rounded-2xl flex items-center justify-center mb-5`}><Icon size={24} aria-hidden="true" /></div>
              <h2 className="text-xl sm:text-2xl font-heading font-normal text-haven-ink">{title}</h2>
              <p className="mt-1 text-sm text-gray-600">{who}</p>
              <ul className="mt-5 space-y-3">
                {items.map(item => <li key={item} className="flex gap-2.5 text-sm text-gray-600"><Check size={16} className={`${check} shrink-0 mt-0.5`} aria-hidden="true" />{item}</li>)}
              </ul>
            </div>
          ))}
        </div>

        {/* How it works with Haven, in three steps. */}
        <section className="bg-white rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-10 border border-gray-100 shadow-premium mb-8 sm:mb-14" aria-labelledby="partners-how">
          <h2 id="partners-how" className="font-heading font-normal text-center text-xl sm:text-2xl text-haven-ink mb-8">Comment ça se passe</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8">
            {[
              ['Vous nous contactez', 'Dites-nous combien de personnes, dans quelles villes et à quelles périodes.'],
              ['Vous relayez Haven', 'Nous vous fournissons une présentation à transmettre à vos étudiants ou collaborateurs.'],
              ['Ils réservent', 'Chacun crée son compte, le fait vérifier et réserve directement la chambre qui lui convient.'],
            ].map(([title, text], index) => (
              <li key={title} className="text-center sm:text-left">
                <span className="mx-auto sm:mx-0 flex h-9 w-9 items-center justify-center rounded-full bg-haven-navy text-sm font-bold text-white">{index + 1}</span>
                <p className="mt-3 font-heading text-lg font-normal text-haven-ink">{title}</p>
                <p className="mt-1 text-sm text-gray-500 leading-relaxed">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Contact */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 items-start">
          <div className="lg:col-span-5">
            <div className="bg-haven-navy rounded-[1.75rem] sm:rounded-[2rem] p-6 sm:p-8 text-white shadow-premium">
              <h2 className="font-heading font-normal text-xl sm:text-2xl">Parlons-en</h2>
              <p className="mt-3 text-sm text-gray-300 leading-relaxed">Pour vous répondre au mieux, précisez dans votre message :</p>
              <ul className="mt-4 space-y-2 text-sm text-gray-200">
                {['le nombre de personnes à loger', 'les villes concernées', 'les périodes (dates ou rythme d’alternance)'].map(item => <li key={item} className="flex gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-haven-red" aria-hidden="true" />{item}</li>)}
              </ul>
              <p className="mt-6 pt-5 border-t border-white/10 text-sm text-white/80">L’équipe Haven vous répond par e-mail.</p>
            </div>
          </div>

          {/* Partner register form */}
          <div className="lg:col-span-7 bg-white rounded-[1.75rem] sm:rounded-[2rem] p-5 sm:p-10 border border-gray-100 shadow-premium">
            <h2 className="font-heading font-normal text-xl sm:text-2xl text-haven-ink mb-2">Nous contacter</h2>
            <p className="text-sm text-gray-700 mb-6 font-medium">Les champs marqués d’un astérisque sont obligatoires.</p>
            
            {isSuccess ? <div role="status" className="rounded-2xl bg-green-50 p-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-green-700" aria-hidden="true" />
              <p className="mt-3 font-heading text-xl text-haven-ink">Votre demande a bien été reçue.</p>
              <p className="mt-2 text-base text-gray-700">L’équipe Haven vous répondra par e-mail.</p>
              <button type="button" onClick={() => setIsSuccess(false)} className="mt-5 min-h-11 rounded-xl border border-gray-300 bg-white px-5 text-sm font-semibold text-haven-ink hover:bg-gray-50">Envoyer une autre demande</button>
            </div> :
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 animate-fade-in">
                  <label className="text-sm font-bold text-gray-700">Votre nom complet *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData(p => ({ ...p, name: e.target.value }))}
                    placeholder="Prénom Nom"
                    className="w-full text-sm font-medium px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-gray-700">Établissement / Organisme</label>
                  <input
                    type="text"
                    value={formData.organization}
                    onChange={e => setFormData(p => ({ ...p, organization: e.target.value }))}
                    placeholder="Nom de l’école ou de l’entreprise"
                    className="w-full text-sm font-medium px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-gray-700">Vous êtes</label>
                  <select
                    value={formData.orgType}
                    onChange={e => setFormData(p => ({ ...p, orgType: e.target.value }))}
                    className="w-full text-sm font-medium text-haven-ink px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all"
                  >
                    <option value="SCHOOL">Une école ou une université</option>
                    <option value="COMPANY">Une entreprise</option>
                    <option value="ASSOCIATION">Une association ou autre</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-gray-700">E-mail professionnel *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={e => setFormData(p => ({ ...p, email: e.target.value }))}
                    placeholder="prenom.nom@organisation.fr"
                    className="w-full text-sm font-medium px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-bold text-gray-700">Numéro de téléphone *</label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={e => setFormData(p => ({ ...p, phone: e.target.value }))}
                  placeholder="+33 6 12 34 56 78"
                  className="w-full text-sm font-medium px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-bold text-gray-700">Votre besoin *</label>
                <textarea
                  required
                  rows={4}
                  value={formData.message}
                  onChange={e => setFormData(p => ({ ...p, message: e.target.value }))}
                  placeholder="Nombre de personnes, villes, périodes…"
                  className="w-full text-sm font-medium px-4 py-3 rounded-xl border border-gray-100 bg-gray-50 focus:bg-white focus:outline-none focus:border-haven-navy transition-all resize-none"
                ></textarea>
              </div>

              {missing && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">Veuillez remplir les champs obligatoires (nom, e-mail, téléphone, message).</p>}
              {failure && !missing && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">Votre demande n’a pas été envoyée.</p>
                <p className="mt-1">{failure} Vos informations sont conservées.</p>
              </div>}

              <button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="w-full min-h-12 py-4 bg-haven-navy hover:bg-haven-navy-deep text-white font-extrabold rounded-2xl transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isSubmitting ? "Envoi en cours…" : failure ? <><RotateCcw size={18} aria-hidden="true" />Réessayer</> : <>Envoyer ma demande<ArrowRight size={18} aria-hidden="true" /></>}
              </button>
            </form>}
          </div>
        </div>

      </div>
    </div>
  );
};
