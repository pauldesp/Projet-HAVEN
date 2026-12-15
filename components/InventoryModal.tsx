import { useSheet } from './useSheet';
import { pickFile } from '../services/filePicker';
import { CHECKIN_VERSION, CHECKIN_AREAS, CHECKIN_QUESTIONS, emptyCheckinAssessments, checkinHasIssue as assessmentHasIssue, type CheckinArea, type CheckinField, type CheckinAssessment } from '../services/checkinAssessment';
import { CleaningPolicyNotice } from './CleaningPolicyNotice';
import { CLEANING_POLICY_VERSION, CHECKOUT_ROOM_TASKS, CHECKOUT_COMMON_TASKS, CHECKOUT_TASK_LABELS } from '../services/cleaningPolicy';
import { MAX_CHECKIN_PHOTOS_PER_AREA } from '../services/inventoryPayload';
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Camera, Check, CheckCircle, ChevronLeft, ChevronRight, Home, Info, KeyRound, Loader2, Sparkles, X } from 'lucide-react';
import { Button } from './Button';
import { Booking, Listing, Room } from '../types';
import { prepareImageForStorage } from '../services/images';
import { userFacingErrorMessage } from '../services/errorHandling';
import { formatScheduledMoment, getInventoryTiming } from '../services/inventoryTiming';
import { useAuth } from '../contexts/AuthContext';

interface InventoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'IN' | 'OUT';
  booking: Booking;
  listing?: Listing;
  room?: Room;
  onComplete: (data: any) => Promise<void>;
  /** Occupant stay space: no Haven account, the link itself identifies the stay. */
  withoutAccount?: boolean;
}

type CheckoutChecklistKey = keyof typeof CHECKOUT_TASK_LABELS;

const checkoutChecklistLabels = CHECKOUT_TASK_LABELS;

async function selectInventoryPhoto(): Promise<string | null> {
  const file = await pickFile('image/*');
  return file ? prepareImageForStorage(file, 10 * 1024 * 1024) : null;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  isOpen,
  onClose,
  type,
  booking,
  listing,
  room,
  onComplete,
  withoutAccount = false,
}) => {
  const { currentUser } = useAuth();
  const [step, setStep] = useState(1);
  const sheet = useSheet(onClose);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isForcedOverride, setIsForcedOverride] = useState(false);
  const [earlyDepartureReason, setEarlyDepartureReason] = useState('');

  const [checkoutChecklist, setCheckoutChecklist] = useState<Record<CheckoutChecklistKey, boolean>>(() => Object.fromEntries(Object.keys(CHECKOUT_TASK_LABELS).map(key => [key, false])) as Record<CheckoutChecklistKey, boolean>);

  const [checkoutPhotos, setCheckoutPhotos] = useState<Record<'ROOM' | 'KITCHEN' | 'COMMONS' | 'BATHROOM' | 'KEYS' | 'DAMAGE', string[]>>({
    ROOM: [],
    KITCHEN: [],
    COMMONS: [],
    BATHROOM: [],
    KEYS: [],
    DAMAGE: [],
  });
  const [hasDamage, setHasDamage] = useState(false);
  const [damageDescription, setDamageDescription] = useState('');

  const [checkinAssessments, setCheckinAssessments] = useState(emptyCheckinAssessments);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setError(null);
    setIsForcedOverride(false);
    setEarlyDepartureReason('');
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, type, booking.id]);

  useEffect(() => {
    setCheckoutChecklist(Object.fromEntries(Object.keys(CHECKOUT_TASK_LABELS).map(key => [key, false])) as Record<CheckoutChecklistKey, boolean>);
    setCheckoutPhotos({ ROOM: [], KITCHEN: [], COMMONS: [], BATHROOM: [], KEYS: [], DAMAGE: [] });
    setHasDamage(false); setDamageDescription('');
    setCheckinAssessments(emptyCheckinAssessments());
  }, [booking.id, type]);

  const [clockNow, setClockNow] = useState(() => new Date());
  useEffect(() => {
    if (!isOpen) return;
    setClockNow(new Date());
    const timer = setInterval(() => setClockNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, [isOpen]);
  const inventoryTiming = getInventoryTiming(booking, listing, type, clockNow);

  if (!isOpen) return null;

  const toggleCheckoutItem = (key: CheckoutChecklistKey) => {
    setCheckoutChecklist(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const addCheckoutPhoto = async (category: keyof typeof checkoutPhotos) => {
    if (checkoutPhotos[category].length >= 2) { setError('Deux photos maximum par catégorie.'); return; }
    try {
      const photo = await selectInventoryPhoto();
      if (photo) setCheckoutPhotos(prev => ({ ...prev, [category]: [...prev[category], photo] }));
    } catch (error) { setError(error instanceof Error ? error.message : 'Photo illisible.'); }
  };

  const removeCheckoutPhoto = (category: keyof typeof checkoutPhotos, index: number) => {
    setCheckoutPhotos(prev => ({
      ...prev,
      [category]: prev[category].filter((_, i) => i !== index),
    }));
  };

  const setCheckinChoice = (
    area: CheckinArea,
    field: CheckinField,
    value: boolean,
  ) => {
    setCheckinAssessments(prev => ({
      ...prev,
      [area]: { ...prev[area], [field]: value },
    }));
  };

  const addCheckinPhoto = async (area: CheckinArea) => {
    if (checkinAssessments[area].photos.length >= (area === 'ARRIVAL' ? 2 : MAX_CHECKIN_PHOTOS_PER_AREA)) { setError(area === 'ARRIVAL' ? 'Deux photos maximum pour l’arrivée.' : 'Cinq photos maximum par espace.'); return; }
    try {
      const photo = await selectInventoryPhoto();
      if (photo) setCheckinAssessments(prev => prev[area].photos.length >= (area === 'ARRIVAL' ? 2 : MAX_CHECKIN_PHOTOS_PER_AREA) ? prev : ({ ...prev, [area]: { ...prev[area], photos: [...prev[area].photos, photo] } }));
    } catch (error) { setError(error instanceof Error ? error.message : 'Photo illisible.'); }
  };

  const removeCheckinPhoto = (area: CheckinArea, index: number) => {
    setCheckinAssessments(prev => ({
      ...prev,
      [area]: {
        ...prev[area],
        photos: prev[area].photos.filter((_, i) => i !== index),
      },
    }));
  };

  const checkinAreaComplete = (area: CheckinArea) => {
    const assessment = checkinAssessments[area];
    return Object.keys(CHECKIN_QUESTIONS[area]).every(key => typeof assessment[key as CheckinField] === 'boolean');
  };

  const checkinHasIssue = (area: CheckinArea) => {
    const assessment = checkinAssessments[area];
    return assessmentHasIssue(assessment);
  };

  const checkinIssueComplete = (area: CheckinArea) => {
    if (!checkinHasIssue(area)) return true;
    const assessment = checkinAssessments[area];
    return assessment.comment.trim().length >= 5 && (area === 'ARRIVAL' || assessment.photos.length >= 1);
  };

  const checkoutStepOneComplete = Object.keys(CHECKOUT_ROOM_TASKS).every(key => checkoutChecklist[key as CheckoutChecklistKey]) && checkoutPhotos.ROOM.length >= 2;
  const checkoutStepTwoComplete = Object.keys(CHECKOUT_COMMON_TASKS).every(key => checkoutChecklist[key as CheckoutChecklistKey]) && checkoutPhotos.KITCHEN.length >= 1 && checkoutPhotos.COMMONS.length >= 1 && checkoutPhotos.BATHROOM.length >= 1;

  const checkoutStepThreeComplete =
    checkoutChecklist.safety_closed &&
    checkoutChecklist.keys_deposited &&
    checkoutPhotos.KEYS.length >= 1 &&
    (hasDamage
      ? damageDescription.trim().length >= 5 && checkoutPhotos.DAMAGE.length >= 1
      : checkoutChecklist.no_new_damage);

  const handleSubmit = async () => {
    if (!currentUser && !withoutAccount) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const freshTiming = getInventoryTiming(booking, listing, type);
      if (freshTiming.isExpired || (!freshTiming.isAvailable && !freshTiming.isEarlyDeparture)) throw new Error('Cet état des lieux ne peut pas être réalisé à cette date.');
      if (!inventoryTiming.isAvailable && !(type === 'OUT' && inventoryTiming.isEarlyDeparture && isForcedOverride)) {
        throw new Error(`L’état des lieux est disponible à partir du ${formatScheduledMoment(inventoryTiming.scheduledAt, inventoryTiming.timeZone)}.`);
      }
      if (type === 'OUT' && inventoryTiming.isEarlyDeparture && earlyDepartureReason.trim().length < 10) {
        throw new Error('Indiquez le motif de votre départ anticipé.');
      }
      if (type === 'IN') {
        if (!CHECKIN_AREAS.every(checkinAreaComplete)) {
          throw new Error('Répondez aux contrôles de la chambre, des espaces communs et de votre arrivée.');
        }
        if (!CHECKIN_AREAS.every(checkinIssueComplete)) {
          throw new Error('Décrivez chaque problème et ajoutez une photo pour les non-conformités de la chambre ou des espaces communs.');
        }

        const nonConformities = CHECKIN_AREAS
          .filter(checkinHasIssue)
          .map(area => ({
            area,
            ...checkinAssessments[area],
          }));

        await onComplete({
          type: 'IN',
          condition: nonConformities.length === 0 ? 'EXCELLENT' : 'ISSUE_REPORTED',
          checkinVersion: CHECKIN_VERSION,
          checkinAssessments,
          nonConformities,
        });
      } else {
        if (!checkoutStepOneComplete || !checkoutStepTwoComplete || !checkoutStepThreeComplete) {
          throw new Error('Merci de terminer les validations et les photos obligatoires avant de confirmer votre départ.');
        }

        const flatPhotos = Object.values(checkoutPhotos).flat();
        const checklist = {
          ...checkoutChecklist,
          damage_reported: hasDamage,
        };
        const incidentReport = hasDamage
          ? {
              category: 'État du logement',
              subCategory: 'Dégradation signalée au départ',
              description: damageDescription,
              photo: checkoutPhotos.DAMAGE[0] || '',
            }
          : { category: '', subCategory: '', description: '', photo: '' };

        await onComplete({
          type: 'OUT',
          cleaningPolicyVersion: CLEANING_POLICY_VERSION,
          condition: 'EXCELLENT',
          checklist,
          photos: checkoutPhotos,
          allPhotos: flatPhotos,
          incidentReport,
          isEarlyDeparture: inventoryTiming.isEarlyDeparture,
          earlyDepartureReason: inventoryTiming.isEarlyDeparture ? earlyDepartureReason.trim() : undefined,
          scheduledDepartureAt: inventoryTiming.scheduledAt.toISOString(),
        });
      }

      setStep(1);
      onClose();
    } catch (e: unknown) {
      console.error('Error creating inventory report', e);
      setError(e instanceof Error ? e.message : userFacingErrorMessage(e));
    } finally {
      setIsSubmitting(false);
    }
  };

  const maxSteps = type === 'IN' ? 2 : 4;

  return (
    <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center md:p-4">
      <div ref={sheet.backdropRef} className="haven-backdrop absolute inset-0 bg-haven-navy/45 backdrop-blur-md" onClick={sheet.requestClose} />

      <div ref={sheet.panelRef} className="haven-sheet haven-dialog-panel relative bg-white rounded-t-[2rem] md:rounded-[2rem] w-full max-w-4xl max-h-[94dvh] md:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        <div {...sheet.dragProps} className="shrink-0 bg-white"><div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-gray-200 md:hidden" aria-hidden="true" />
        <div className="px-5 py-5 md:px-8 md:py-6 border-b border-gray-100 flex items-center justify-between bg-white">
          <div>
            <p className="text-[11px] font-bold text-haven-red mb-1">
              {type === 'IN' ? 'Arrivée autonome' : 'Départ autonome'}
            </p>
            <h2 className="font-heading font-normal text-xl md:text-2xl text-haven-ink">
              {type === 'IN' ? "Contrôle d'entrée" : 'Restitution du logement'}
            </h2>
            <p className="text-xs md:text-sm text-gray-500 mt-1">
              {listing?.title || 'Logement'}{room?.name ? ` • ${room.name}` : ''}
            </p>
          </div>
          <button onClick={sheet.requestClose} className="p-2.5 hover:bg-gray-100 rounded-full text-gray-500" aria-label="Fermer">
            <X size={22} />
          </button>
        </div>
        </div>

        <div className="h-1.5 bg-gray-100">
          <div
            className="h-full bg-haven-red transition-all duration-300"
            style={{ width: `${Math.min(100, (step / maxSteps) * 100)}%` }}
          />
        </div>

        <div className="haven-dialog-scroll flex-1 overflow-y-auto p-5 md:p-8">
          {(inventoryTiming.isExpired || (type === 'OUT' && !inventoryTiming.isAvailable && !inventoryTiming.isEarlyDeparture)) ? <p className="p-8 text-center">Cet état des lieux ne peut pas être réalisé à cette date.</p> : type === 'IN' && !inventoryTiming.isAvailable ? (
            <div className="min-h-[420px] flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-6">
              <div className="w-20 h-20 rounded-full bg-haven-navy/5 text-haven-ink flex items-center justify-center">
                <KeyRound size={36} />
              </div>
              <div>
                <h3 className="text-2xl font-heading font-normal text-haven-ink">Arrivée bientôt disponible</h3>
                <p className="text-gray-600 mt-3 leading-relaxed">
                  Votre état des lieux d’entrée sera disponible à partir du {formatScheduledMoment(inventoryTiming.scheduledAt, inventoryTiming.timeZone)}.
                </p>
              </div>
            </div>
          ) : type === 'OUT' && !inventoryTiming.isAvailable && !isForcedOverride ? (
            <div className="min-h-[420px] flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-6">
              <div className="w-20 h-20 rounded-full bg-haven-sand text-haven-red flex items-center justify-center">
                <AlertTriangle size={36} />
              </div>
              <div>
                <h3 className="text-2xl font-heading font-normal text-haven-ink">Départ anticipé</h3>
                <p className="text-gray-600 mt-3 leading-relaxed">
                  Le départ est prévu le {formatScheduledMoment(inventoryTiming.scheduledAt, inventoryTiming.timeZone)}.
                  Si vous quittez définitivement le logement avant cette échéance, indiquez votre motif pour poursuivre.
                </p>
              </div>
              <div className="w-full max-w-md space-y-3 text-left">
                <label className="block text-sm font-bold text-haven-ink" htmlFor="early-departure-reason">Motif du départ anticipé</label>
                <textarea
                  id="early-departure-reason"
                  value={earlyDepartureReason}
                  onChange={event => setEarlyDepartureReason(event.target.value)}
                  placeholder="Expliquez brièvement pourquoi vous devez quitter le logement plus tôt."
                  rows={4}
                  className="w-full rounded-2xl border border-gray-200 p-4 text-sm outline-none focus:ring-2 focus:ring-haven-navy/20"
                />
                <Button
                  fullWidth
                  disabled={earlyDepartureReason.trim().length < 10}
                  onClick={() => setIsForcedOverride(true)}
                >
                  Continuer avec un départ anticipé
                </Button>
              </div>
            </div>
          ) : type === 'IN' ? (
            <>
              {step === 1 && (
                <div className="space-y-8">
                  <div className="bg-haven-cream rounded-3xl p-5 md:p-6 border border-gray-100">
                    <div className="flex items-start gap-3">
                      <CheckCircle className="text-haven-red mt-0.5" size={22} />
                      <div>
                        <h3 className="font-bold text-haven-ink">Vous êtes le contrôle qualité final</h3>
                        <p className="text-sm text-gray-600 mt-1 leading-relaxed">
                          Vérifiez la chambre, les espaces communs, les équipements et le mobilier annoncés, puis confirmez que l’accès au logement et la récupération des clés se sont bien passés.
                        </p>
                      </div>
                    </div>
                  </div>

                  <CheckinCard
                    area="ROOM"
                    title="Ma chambre"
                    subtitle="Propreté, état général, équipements et mobilier annoncés."
                    assessment={checkinAssessments.ROOM}
                    onChoice={(field, value) => setCheckinChoice('ROOM', field, value)}
                    onComment={comment => setCheckinAssessments(prev => ({ ...prev, ROOM: { ...prev.ROOM, comment } }))}
                    onAddPhoto={() => addCheckinPhoto('ROOM')}
                    onRemovePhoto={index => removeCheckinPhoto('ROOM', index)}
                  />

                  <CheckinCard
                    area="COMMONS"
                    title="Espaces communs"
                    subtitle="Cuisine, séjour, salle d’eau : propreté, équipements et mobilier."
                    assessment={checkinAssessments.COMMONS}
                    onChoice={(field, value) => setCheckinChoice('COMMONS', field, value)}
                    onComment={comment => setCheckinAssessments(prev => ({ ...prev, COMMONS: { ...prev.COMMONS, comment } }))}
                    onAddPhoto={() => addCheckinPhoto('COMMONS')}
                    onRemovePhoto={index => removeCheckinPhoto('COMMONS', index)}
                  />
                  <CheckinCard area="ARRIVAL" title="Mon arrivée et les clés" subtitle="Confirmez que les indications d’accès et la remise des clés ont permis votre arrivée autonome."
                    assessment={checkinAssessments.ARRIVAL} onChoice={(field, value) => setCheckinChoice('ARRIVAL', field, value)}
                    onComment={comment => setCheckinAssessments(prev => ({ ...prev, ARRIVAL: { ...prev.ARRIVAL, comment } }))}
                    onAddPhoto={() => addCheckinPhoto('ARRIVAL')} onRemovePhoto={index => removeCheckinPhoto('ARRIVAL', index)} />
                </div>
              )}

              {step === 2 && (
                <div className="max-w-2xl mx-auto text-center py-6 md:py-10 space-y-6">
                  <div className="w-20 h-20 mx-auto rounded-full bg-green-50 text-green-600 flex items-center justify-center">
                    <CheckCircle size={38} />
                  </div>
                  <div>
                    <h3 className="text-2xl font-heading font-normal text-haven-ink">Confirmez votre arrivée</h3>
                    <p className="text-gray-600 mt-3 leading-relaxed">
                      {CHECKIN_AREAS.some(checkinHasIssue)
                        ? 'Vous avez signalé une non-conformité. Vos photos et commentaires seront conservés avec l’état des lieux horodaté.'
                        : 'Tout est conforme. Votre validation sera conservée comme contrôle d’entrée horodaté.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-left">
                    <SummaryStatus label="Chambre" ok={!checkinHasIssue('ROOM')} />
                    <SummaryStatus label="Espaces communs" ok={!checkinHasIssue('COMMONS')} />
                    <SummaryStatus label="Arrivée et clés" ok={!checkinHasIssue('ARRIVAL')} />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-7">
                  <IntroBlock
                    icon={<Sparkles size={24} />}
                    title="1. Ma chambre"
                    text="Laissez votre espace privatif propre, rangé, vide de vos affaires et prêt pour le prochain locataire."
                  />
                  <CleaningPolicyNotice />
                  <CheckoutTasks tasks={CHECKOUT_ROOM_TASKS} checklist={checkoutChecklist} onToggle={toggleCheckoutItem} />
                  <p className="text-sm text-gray-600 leading-relaxed">La personne chargée du ménage récupérera le sac de linge pour laver la parure et la remettre en place.</p>
                  <PhotoSection
                    label="Photos de votre chambre"
                    helper="2 photos requises"
                    minPhotos={2}
                    guidance="Prenez une vue d’ensemble montrant le sol, le lit sans sa parure et le sac de linge, puis une vue des surfaces et rangements nettoyés et vidés."
                    photos={checkoutPhotos.ROOM}
                    onAdd={() => addCheckoutPhoto('ROOM')}
                    onRemove={i => removeCheckoutPhoto('ROOM', i)}
                  />
                </div>
              )}

              {step === 2 && (
                <div className="space-y-7">
                  <IntroBlock
                    icon={<Home size={24} />}
                    title="2. Espaces communs"
                    text="Remettez les espaces partagés au niveau que vous aimeriez trouver en arrivant."
                  />
                  <CheckoutTasks tasks={CHECKOUT_COMMON_TASKS} checklist={checkoutChecklist} onToggle={toggleCheckoutItem} />
                  <div className="grid md:grid-cols-2 gap-5">
                    <PhotoSection label="Cuisine" helper="1 photo minimum" minPhotos={1} guidance="Montrez le plan de travail, les plaques et l’évier nettoyés, sans vaisselle laissée en attente." photos={checkoutPhotos.KITCHEN} onAdd={() => addCheckoutPhoto('KITCHEN')} onRemove={i => removeCheckoutPhoto('KITCHEN', i)} compact />
                    <PhotoSection label="Espaces communs" helper="1 photo minimum" minPhotos={1} guidance="Montrez les espaces partagés que vous avez utilisés, propres et remis en ordre." photos={checkoutPhotos.COMMONS} onAdd={() => addCheckoutPhoto('COMMONS')} onRemove={i => removeCheckoutPhoto('COMMONS', i)} compact />
                    <PhotoSection label="Salle de bain et sanitaires" helper="1 photo minimum des espaces utilisés" minPhotos={1} guidance="Montrez la douche, le lavabo et les sanitaires utilisés après nettoyage." photos={checkoutPhotos.BATHROOM} onAdd={() => addCheckoutPhoto('BATHROOM')} onRemove={i => removeCheckoutPhoto('BATHROOM', i)} compact />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-7">
                  <IntroBlock
                    icon={<KeyRound size={24} />}
                    title="3. Clés et état du logement"
                    text="Terminez votre départ de façon autonome et signalez immédiatement toute dégradation nouvelle."
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setHasDamage(false);
                        setCheckoutChecklist(prev => ({ ...prev, no_new_damage: true }));
                      }}
                      className={`p-4 rounded-2xl border text-left transition-all ${!hasDamage && checkoutChecklist.no_new_damage ? 'border-green-300 bg-green-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                    >
                      <CheckCircle className="text-green-600 mb-2" size={22} />
                      <div className="font-bold text-haven-ink">Aucune nouvelle dégradation</div>
                      <div className="text-xs text-gray-500 mt-1">Le logement est dans l’état attendu.</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHasDamage(true);
                        setCheckoutChecklist(prev => ({ ...prev, no_new_damage: false }));
                      }}
                      className={`p-4 rounded-2xl border text-left transition-all ${hasDamage ? 'border-amber-300 bg-haven-sand' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                    >
                      <AlertTriangle className="text-haven-red mb-2" size={22} />
                      <div className="font-bold text-haven-ink">Je signale une dégradation</div>
                      <div className="text-xs text-gray-500 mt-1">Ajoutez une description et une preuve photo.</div>
                    </button>
                  </div>

                  {hasDamage && (
                    <div className="p-5 rounded-2xl bg-haven-sand border border-gray-200 space-y-4">
                      <textarea
                        value={damageDescription}
                        onChange={e => setDamageDescription(e.target.value)}
                        placeholder="Décrivez précisément la dégradation..."
                        rows={3}
                        className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-haven-navy/20"
                      />
                      <PhotoSection label="Photo de la dégradation" helper="1 photo minimum" minPhotos={1} guidance="Montrez clairement la dégradation ; une seconde vue peut aider à la situer." photos={checkoutPhotos.DAMAGE} onAdd={() => addCheckoutPhoto('DAMAGE')} onRemove={i => removeCheckoutPhoto('DAMAGE', i)} compact />
                    </div>
                  )}

                  <ChecklistItem checked={checkoutChecklist.safety_closed} label={checkoutChecklistLabels.safety_closed} onClick={() => toggleCheckoutItem('safety_closed')} />
                  <ChecklistItem checked={checkoutChecklist.keys_deposited} label={checkoutChecklistLabels.keys_deposited} onClick={() => toggleCheckoutItem('keys_deposited')} />
                  <PhotoSection label="Preuve de dépôt des clés" helper="1 photo minimum" minPhotos={1} guidance="Photographiez les clés à l’emplacement de restitution prévu. Évitez de montrer un code d’accès." photos={checkoutPhotos.KEYS} onAdd={() => addCheckoutPhoto('KEYS')} onRemove={i => removeCheckoutPhoto('KEYS', i)} compact />
                </div>
              )}

              {step === 4 && (
                <div className="space-y-8">
                  <div className="text-center max-w-2xl mx-auto">
                    <div className="w-20 h-20 mx-auto rounded-full bg-haven-red/10 text-haven-red flex items-center justify-center mb-5">
                      <Check size={38} />
                    </div>
                    <h3 className="text-2xl font-heading font-normal text-haven-ink">Dernière étape</h3>
                    <p className="text-gray-600 mt-3">
                      Vérifiez les tâches déclarées et vos photos. En validant, vous confirmez avoir effectué la remise en état de départ. Le contrôle sera horodaté et disponible dans vos documents.
                    </p>
                  </div>

                  <div className="rounded-3xl border border-gray-200 overflow-hidden">
                    <div className="bg-haven-navy text-white p-5 flex items-center justify-between gap-3">
                      <h4 className="font-bold">Votre checklist de départ</h4>
                      <span className="text-sm">{Object.values(checkoutPhotos).reduce((count, photos) => count + photos.length, 0)} photos jointes</span>
                    </div>
                    <div className="p-5 space-y-5">
                      <CheckoutTasks tasks={CHECKOUT_ROOM_TASKS} checklist={checkoutChecklist} onToggle={() => setStep(1)} title="Ma chambre" />
                      <CheckoutTasks tasks={CHECKOUT_COMMON_TASKS} checklist={checkoutChecklist} onToggle={() => setStep(2)} title="Espaces communs" />
                      <div className="flex items-center gap-2 text-sm text-haven-ink"><CheckCircle size={18} className="text-green-600" /> Accès sécurisés et clés restituées</div>
                      <p className="text-sm text-gray-600">{hasDamage ? `Dégradation signalée : ${damageDescription}` : 'Aucune nouvelle dégradation signalée.'}</p>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {Object.entries(checkoutPhotos).flatMap(([category, photos]) => photos.map((photo, index) => (
                          <img key={`${category}-${index}`} src={photo} alt={`${({ ROOM: 'Chambre', KITCHEN: 'Cuisine', COMMONS: 'Espaces communs', BATHROOM: 'Sanitaires', KEYS: 'Clés', DAMAGE: 'Dégradation' } as Record<string, string>)[category]} — photo ${index + 1}`} className="aspect-square w-full rounded-xl object-cover" />
                        )))}
                      </div>
                      <button type="button" onClick={() => setStep(1)} className="text-sm font-bold text-haven-red underline underline-offset-4">Revoir ma checklist et mes photos</button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-haven-red/10 bg-haven-red/[0.04] p-5 text-sm text-gray-600">
                    Après la fin de votre séjour, vous aurez 7 jours pour noter le logement et laisser un commentaire. Une note de 5/5 sera attribuée automatiquement à l’expiration du délai si aucun avis n’est publié.
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>

        {!(inventoryTiming.isExpired || (type === 'OUT' && !inventoryTiming.isAvailable && !inventoryTiming.isEarlyDeparture)) && !((type === 'IN' && !inventoryTiming.isAvailable) || (type === 'OUT' && !inventoryTiming.isAvailable && !isForcedOverride)) && (
          <div className="haven-dialog-footer shrink-0 border-t border-gray-100 bg-white p-3 sm:p-4 md:px-8 md:py-5 flex items-center justify-between gap-3">
            <Button
              variant="outline"
              onClick={() => (step === 1 ? onClose() : setStep(prev => Math.max(1, prev - 1)))}
              className="flex items-center gap-2"
            >
              <ChevronLeft size={18} /> {step === 1 ? 'Fermer' : 'Retour'}
            </Button>

            {step < maxSteps ? (
              <Button
                onClick={() => {
                  setError(null);
                  if (type === 'IN' && step === 1) {
                    if (!CHECKIN_AREAS.every(checkinAreaComplete)) {
                      setError('Répondez à tous les contrôles de la chambre, des espaces communs et de votre arrivée.');
                      return;
                    }
                    if (!CHECKIN_AREAS.every(checkinIssueComplete)) {
                      setError('Décrivez chaque problème et ajoutez une photo pour les non-conformités de la chambre ou des espaces communs.');
                      return;
                    }
                  }
                  if (type === 'OUT' && step === 1 && !checkoutStepOneComplete) {
                    setError('Validez les deux points et ajoutez au moins 2 photos de la chambre.');
                    return;
                  }
                  if (type === 'OUT' && step === 2 && !checkoutStepTwoComplete) {
                    setError('Validez les espaces communs et ajoutez les photos demandées.');
                    return;
                  }
                  if (type === 'OUT' && step === 3 && !checkoutStepThreeComplete) {
                    setError(hasDamage ? 'Ajoutez une description et une photo de la dégradation, puis la preuve de dépôt des clés.' : 'Confirmez l’absence de dégradation et ajoutez la preuve de dépôt des clés.');
                    return;
                  }
                  setStep(prev => prev + 1);
                }}
                className="flex items-center gap-2"
              >
                Continuer <ChevronRight size={18} />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={isSubmitting} className="flex items-center gap-2">
                {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle size={18} />}
                {type === 'IN' ? 'Valider mon arrivée' : 'Valider mon départ'}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const IntroBlock: React.FC<{ icon: React.ReactNode; title: string; text: string }> = ({ icon, title, text }) => (
  <div className="rounded-3xl bg-haven-cream border border-gray-100 p-5 md:p-6 flex items-start gap-4">
    <div className="w-11 h-11 rounded-2xl bg-white text-haven-red flex items-center justify-center shadow-sm shrink-0">{icon}</div>
    <div>
      <h3 className="font-heading font-normal text-xl text-haven-ink">{title}</h3>
      <p className="text-sm text-gray-600 mt-1 leading-relaxed">{text}</p>
    </div>
  </div>
);

const CheckoutTasks: React.FC<{ tasks: Record<string, string>; checklist: Record<CheckoutChecklistKey, boolean>; onToggle: (key: CheckoutChecklistKey) => void; title?: string }> = ({ tasks, checklist, onToggle, title = 'À faire avant de partir' }) => {
  const entries = Object.entries(tasks);
  const done = entries.filter(([key]) => checklist[key as CheckoutChecklistKey]).length;
  return (
    <section className="space-y-3" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-bold text-haven-ink">{title}</h4>
        <span role="status" className="text-xs font-semibold text-gray-500">{done}/{entries.length} tâches effectuées</span>
      </div>
      <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={entries.length} aria-valuenow={done} className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full bg-haven-red transition-all" style={{ width: `${done / entries.length * 100}%` }} />
      </div>
      {entries.map(([key, label]) => <ChecklistItem key={key} checked={checklist[key as CheckoutChecklistKey]} label={label} onClick={() => onToggle(key as CheckoutChecklistKey)} />)}
    </section>
  );
};

const ChecklistItem: React.FC<{ checked: boolean; label: string; onClick: () => void }> = ({ checked, label, onClick }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={onClick}
    className={`w-full flex items-center gap-3 p-4 rounded-2xl border text-left transition-all ${checked ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200 hover:border-gray-300'}`}
  >
    <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${checked ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-transparent'}`}>
      <Check size={15} />
    </span>
    <span className="font-medium text-sm text-haven-ink">{label}</span>
  </button>
);

const PhotoSection: React.FC<{
  label: string;
  helper: string;
  photos: string[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  compact?: boolean;
  maxPhotos?: number;
  minPhotos?: number;
  guidance?: string;
}> = ({ label, helper, photos, onAdd, onRemove, compact, maxPhotos = 2, minPhotos, guidance }) => (
  <div className={`rounded-2xl border border-gray-100 bg-gray-50 ${compact ? 'p-4' : 'p-5'}`}>
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
      <div>
        <div className="font-bold text-sm text-haven-ink">{label}</div>
        <div className="text-[11px] text-gray-500">{helper} · {photos.length}/{maxPhotos} photos</div>
      </div>
      <button type="button" disabled={photos.length >= maxPhotos} onClick={onAdd} className="disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-2 rounded-xl bg-white border border-gray-200 px-3 py-2 text-xs font-bold text-haven-ink hover:border-haven-red transition-colors">
        <Camera size={16} /> Ajouter
      </button>
    </div>
    {guidance && <p className="text-sm text-gray-600 leading-relaxed mb-3">{guidance}</p>}
    {minPhotos !== undefined && <p role="status" className={`text-xs font-semibold mb-3 ${photos.length >= minPhotos ? 'text-green-700' : 'text-haven-red'}`}>{photos.length >= minPhotos ? 'Photos requises ajoutées' : `Encore ${minPhotos - photos.length} photo${minPhotos - photos.length > 1 ? 's' : ''} à ajouter`}</p>}
    {photos.length > 0 && (
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {photos.map((photo, index) => (
          <div key={`${photo}-${index}`} className="relative aspect-square rounded-xl overflow-hidden bg-gray-200">
            <img src={photo} alt={`${label} — photo ${index + 1}`} className="w-full h-full object-cover" />
            <button type="button" aria-label={`Supprimer la photo ${index + 1} : ${label}`} onClick={() => onRemove(index)} className="absolute top-1 right-1 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center">
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    )}
  </div>
);

const CheckinCard: React.FC<{
  area: CheckinArea;
  title: string;
  subtitle: string;
  assessment: CheckinAssessment;
  onChoice: (field: CheckinField, value: boolean) => void;
  onComment: (comment: string) => void;
  onAddPhoto: () => void;
  onRemovePhoto: (index: number) => void;
}> = ({ area, title, subtitle, assessment, onChoice, onComment, onAddPhoto, onRemovePhoto }) => {
  const hasIssue = assessmentHasIssue(assessment);
  return (
    <div className="rounded-3xl border border-gray-100 bg-white shadow-sm overflow-hidden">
      <div className="p-5 md:p-6 border-b border-gray-100">
        <h3 className="font-heading font-normal text-xl text-haven-ink">{title}</h3>
        <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
      </div>
      <div className="p-5 md:p-6 space-y-4">
        {Object.entries(CHECKIN_QUESTIONS[area]).map(([key, label]) => <BinaryQuestion key={key} label={label} value={assessment[key as CheckinField] ?? null} onChange={value => onChoice(key as CheckinField, value)} />)}

        {hasIssue && (
          <div className="mt-5 rounded-2xl bg-haven-sand border border-gray-200 p-4 space-y-4">
            <div className="flex items-start gap-2 text-gray-700">
              <Info size={18} className="mt-0.5 shrink-0" />
              <p className="text-xs leading-relaxed">{area === 'ARRIVAL' ? 'Décrivez la difficulté rencontrée. Une photo peut être ajoutée si elle est utile, sans montrer de code d’accès.' : 'Décrivez ce qui n’est pas conforme et ajoutez au moins une photo. Cette preuve sera horodatée.'}</p>
            </div>
            <textarea
              value={assessment.comment}
              maxLength={4500}
              onChange={e => onComment(e.target.value)}
              placeholder={area === 'ARRIVAL' ? 'Ex. Indications imprécises, clé difficile à trouver ou serrure qui fonctionne mal…' : 'Ex. Équipement manquant, meuble abîmé, cuisine sale à mon arrivée…'}
              rows={3}
              className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-haven-navy/20"
            />
            <PhotoSection maxPhotos={area === 'ARRIVAL' ? 2 : MAX_CHECKIN_PHOTOS_PER_AREA} label={area === 'ARRIVAL' ? 'Photos de la difficulté (facultatives)' : 'Photos de la non-conformité'} helper={area === 'ARRIVAL' ? '2 photos maximum' : '1 photo minimum, 5 maximum'} photos={assessment.photos} onAdd={onAddPhoto} onRemove={onRemovePhoto} compact />
          </div>
        )}
      </div>
    </div>
  );
};

const BinaryQuestion: React.FC<{ label: string; value: boolean | null; onChange: (value: boolean) => void }> = ({ label, value, onChange }) => (
  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 py-2">
    <span className="font-medium text-sm text-haven-ink">{label}</span>
    <div className="flex shrink-0 gap-2">
      <button type="button" aria-pressed={value === true} onClick={() => onChange(true)} className={`min-h-11 min-w-14 px-4 py-2 rounded-xl border text-xs font-bold transition-all ${value === true ? 'bg-green-50 border-green-200 text-green-700' : 'bg-white border-gray-200 text-gray-500'}`}>Oui</button>
      <button type="button" aria-pressed={value === false} onClick={() => onChange(false)} className={`min-h-11 min-w-14 px-4 py-2 rounded-xl border text-xs font-bold transition-all ${value === false ? 'bg-red-50 border-red-200 text-red-700' : 'bg-white border-gray-200 text-gray-500'}`}>Non</button>
    </div>
  </div>
);

const SummaryStatus: React.FC<{ label: string; ok: boolean }> = ({ label, ok }) => (
  <div className={`rounded-2xl border p-4 ${ok ? 'bg-green-50 border-green-100' : 'bg-haven-sand border-gray-200'}`}>
    <div className={`text-xs font-bold ${ok ? 'text-green-700' : 'text-haven-red'}`}>{ok ? 'Conforme' : 'Signalement'}</div>
    <div className="font-bold text-haven-ink mt-1">{label}</div>
  </div>
);
