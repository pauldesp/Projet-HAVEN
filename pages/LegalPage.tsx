
import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../services/api';
import { LegalDocument } from '../types';
import { Loader2, ArrowLeft, Check, Clock, ListOrdered } from 'lucide-react';
import { Button } from '../components/Button';
import 'react-quill-new/dist/quill.snow.css';
import { readableLegalHtml } from '../services/legalContent';
import { legalSections, type LegalSection } from '../services/legalToc';

const OWNER_STANDARDS_ID = 'cahier-des-charges-logement-proprietaire';

/**
 * Point 16: a practical checklist before the owners' house standards, kept apart from the official text and pointing
 * to its sections. Each line restates a section of the published text; it adds no criterion.
 */
const STANDARDS_CHECKLIST: { section: number; text: string }[] = [
  { section: 4, text: 'Logement en bon état : murs, sols, portes, plomberie, électricité et chauffage en état de marche, sans humidité, fuite ni nuisibles.' },
  { section: 5, text: 'Chaque chambre : lit et matelas propres, rangement, bureau ou espace de travail, éclairage, occultation, prise électrique.' },
  { section: 6, text: 'Espaces communs : cuisine fonctionnelle, espace repas ou de vie, salle d’eau, WC.' },
  { section: 7, text: 'Équipements obligatoires : réfrigérateur, plaques de cuisson, évier, vaisselle, table et assises, chauffage, eau chaude, internet s’il est annoncé.' },
  { section: 9, text: 'Avant les photos : logement nettoyé, désencombré, rangé, équipements testés.' },
  { section: 12, text: 'Photos récentes, nettes, lumineuses et fidèles, pour chaque pièce importante.' },
  { section: 13, text: 'Disponibilités tenues à jour et réponse rapide aux demandes de Haven et aux incidents.' },
];

function goToSection(id: string) {
  const target = document.getElementById(id);
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  target?.focus({ preventScroll: true });
}

/** Point 38: clickable table of contents. Buttons, not "#" links, which the site's router would take for pages. */
function LegalContents({ sections, title }: { sections: LegalSection[]; title: string }) {
  return <nav aria-label={`Sommaire : ${title}`} className="mb-8 rounded-2xl border border-gray-200 bg-haven-cream p-5 sm:p-6">
    <h2 className="flex items-center gap-2 font-heading text-lg font-normal text-haven-ink"><ListOrdered size={18} aria-hidden="true" />Sommaire</h2>
    <ol className="mt-3 grid gap-x-6 sm:grid-cols-2">
      {sections.map(section => <li key={section.id}>
        <button type="button" onClick={() => goToSection(section.id)} className="flex min-h-11 w-full items-center py-1 text-left text-base text-haven-ink underline-offset-4 hover:text-haven-red hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-haven-navy">{section.label}</button>
      </li>)}
    </ol>
  </nav>;
}

export const LegalPage: React.FC = () => {
  const { docId } = useParams<{ docId: string }>();
  const navigate = useNavigate();
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchDoc = async () => {
      if (!docId) return;
      setIsLoading(true);
      try {
        const data = await apiService.settings.getLegalDocument(docId);
        if (data) {
          setDocument(data as LegalDocument);
        }
      } catch (error) {
        console.error("Error fetching legal document:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDoc();
  }, [docId]);

  const prepared = useMemo(() => document ? legalSections(readableLegalHtml(document.content)) : null, [document]);
  // Point 38: each document gets its own title in the browser tab and history, from its validated title.
  useEffect(() => {
    if (!document) return;
    const previous = window.document.title;
    window.document.title = `${document.title} | Haven`;
    return () => { window.document.title = previous; };
  }, [document]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-haven-cream flex items-center justify-center">
        <Loader2 className="animate-spin text-haven-ink" size={48} />
      </div>
    );
  }

  if (!document) {
    return (
      <div className="min-h-screen bg-haven-cream flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-3xl font-heading font-normal text-haven-ink mb-4">Document non trouvé</h1>
        <p className="text-haven-stone mb-8">Désolé, ce document n'existe pas encore ou a été déplacé.</p>
        <Button onClick={() => navigate('/')}>Retour à l'accueil</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-haven-cream pt-4 sm:pt-8 md:pt-10 pb-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={() => navigate(-1)}
          className="flex min-h-11 items-center gap-2 text-haven-stone hover:text-haven-ink font-bold mb-2 sm:mb-6 transition-colors"
        >
          <ArrowLeft size={20} /> Retour
        </button>

        <div className="bg-white rounded-[1.75rem] sm:rounded-[2rem] shadow-premium p-5 sm:p-8 md:p-12 border border-gray-100 animate-fade-in-up">
          <div className="mb-6 sm:mb-12 border-b border-gray-100 pb-5 sm:pb-8">
            <h1 className="text-2xl sm:text-4xl md:text-5xl font-heading font-normal text-haven-ink mb-2 sm:mb-4">{document.title}</h1>
            <div className="flex items-center gap-2 text-haven-stone text-xs sm:text-sm font-medium">
              <Clock size={16} />
              Dernière mise à jour le {new Date(document.lastUpdated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>

          {docId === OWNER_STANDARDS_ID && prepared && prepared.sections.length > 0 && <section aria-labelledby="standards-checklist" className="mb-8 rounded-2xl bg-haven-sand p-5 sm:p-6">
            <h2 id="standards-checklist" className="font-heading text-lg font-normal text-haven-ink">Liste de vérification avant de publier</h2>
            <p className="mt-1 text-sm text-gray-700">Résumé pratique, non contractuel : seul le texte officiel ci-dessous fait foi.</p>
            <ul className="mt-3 space-y-2">
              {STANDARDS_CHECKLIST.filter(item => prepared.sections.some(section => section.number === item.section)).map(item => <li key={item.section} className="flex gap-2.5 text-base text-gray-800">
                <Check size={16} className="mt-1 shrink-0 text-haven-red" aria-hidden="true" />
                <span>{item.text} <button type="button" onClick={() => goToSection(`section-${item.section}`)} className="inline-flex min-h-11 items-center font-semibold text-haven-navy underline underline-offset-4 sm:min-h-0">Section {item.section}</button></span>
              </li>)}
            </ul>
          </section>}

          {prepared && prepared.sections.length >= 3 && <LegalContents sections={prepared.sections} title={document.title} />}

          {docId === OWNER_STANDARDS_ID && <p className="mb-4 text-sm font-bold text-gray-700">Texte officiel</p>}
          <div className="haven-booking-terms prose prose-sm sm:prose-base prose-slate max-w-none
            prose-headings:font-heading prose-headings:text-haven-ink prose-headings:font-normal
            prose-p:text-haven-stone prose-p:leading-relaxed prose-p:mb-4 prose-p:mt-0
            prose-li:text-haven-stone prose-li:marker:text-haven-ink prose-li:my-1
            prose-strong:text-haven-ink prose-strong:font-normal
            prose-ul:list-disc prose-ul:pl-5 prose-ul:mb-6 prose-ul:mt-2
            prose-ol:list-decimal prose-ol:pl-5 prose-ol:mb-6 prose-ol:mt-2
            prose-a:text-haven-red prose-a:font-normal prose-a:no-underline hover:prose-a:underline
            [&_[id^=section-]]:scroll-mt-24 [&_[id^=section-]]:outline-none
            break-words overflow-hidden"
            dangerouslySetInnerHTML={{ __html: prepared?.html || '' }}
          />
        </div>
      </div>
    </div>
  );
};
