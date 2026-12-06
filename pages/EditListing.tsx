import { askConfirm } from '../components/HavenDialogs';
import { pickFile } from '../services/filePicker';
import { CleaningPolicyNotice } from '../components/CleaningPolicyNotice';
import { CLEANING_POLICY_VERSION } from '../services/cleaningPolicy';
import { ListingPublicInfoFields } from '../components/ListingPublicInfoFields';
import { OwnerStayGuideButton } from '../components/OwnerStayGuideButton';
import { useLanguage } from '../contexts/LanguageContext';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, Loader2, Camera, Plus, Trash2, Maximize2, Bath, Bed, Info, Building, Home as HomeIcon, MapPin, Upload, CheckCircle, Lock } from 'lucide-react';
import { Button } from '../components/Button';
import { AvailabilityBlocker } from '../components/AvailabilityBlocker';
import { useListings } from '../contexts/ListingContext';
import { useAuth } from '../contexts/AuthContext';
import { Listing, Room } from '../types';
import { toast } from 'sonner';
import { hasMissingRoomPhoto, MAX_LISTING_PHOTOS, normalizeListingPhotos } from '../services/media';
import { optimizeListingImages, prepareImageForStorage } from '../services/images';
import { MAX_LISTING_DESCRIPTION_LENGTH } from '../services/listingDescription';
import { hasIncompleteRoom, hasRoomWithoutOption, roomHasAtLeastOneOption } from '../services/roomValidation';
import { AMENITIES_LIST } from '../services/amenities';
import { WardrobeIcon } from '../components/WardrobeIcon';
import { userFacingErrorMessage } from '../services/errorHandling';
import { needsNewReview } from '../services/listingChanges';
import { MIN_LISTING_ROOMS } from '../services/listingReview';

export const EditListing: React.FC = () => {
  const { tr } = useLanguage();
  const guideSection = useRef<HTMLElement>(null);
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  // An administrator correcting someone else's listing returns to the back office.
  const homePath = currentUser?.role === 'ADMIN' ? '/admin/dashboard' : '/owner/dashboard';
  const { getListingById, updateListing } = useListings();
  
  const [listing, setListing] = useState<Listing | null>(null);
  /** Last saved version, to know whether a change needs a new review by Haven. */
  const savedListing = useRef<Listing | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'GENERAL' | 'ROOMS' | 'PHOTOS' | 'AVAILABILITY'>('GENERAL');
  const [showRoomOptionComplianceError, setShowRoomOptionComplianceError] = useState(false);

  useEffect(() => {
    const data = getListingById(id || '');
    if (data) {
      // Check ownership
      if (data.ownerId !== currentUser?.id && currentUser?.role !== 'ADMIN') {
        toast.error("Vous n'êtes pas autorisé à modifier ce logement.");
        navigate(homePath);
        return;
      }
      
      // Ensure all potentially used fields are initialized to avoid uncontrolled component warnings
      const normalizedListing = {
        title: '',
        description: '',
        address: '',
        city: '',
        zipCode: '',
        type: 'APARTMENT',
        surface: 0,
        totalRooms: 0,
        availableRooms: 0,
        bathrooms: 1,
        minStay: 30,
        price: 0,
        amenities: [],
        galleryUrls: [],
        mainPhotoUrl: '',
        cleaningFee: 15,
        checkInTime: '15:00',
        checkOutTime: '11:00',
        bookingMode: 'INSTANT',
        status: 'PENDING',
        ...JSON.parse(JSON.stringify(data))
      };
      
      // Normalize rooms too
      normalizedListing.rooms = (normalizedListing.rooms || []).map((r: any) => ({
        name: '',
        pricePerDay: 40,
        size: 10,
        hasPrivateBath: false,
        hasDesk: false,
        hasLock: false,
        hasWardrobe: false,
        ...r
      }));

      setListing(normalizeListingPhotos(normalizedListing));
      savedListing.current = normalizeListingPhotos(normalizedListing);
    } else {
      toast.error("Logement non trouvé.");
      navigate(homePath);
    }
  }, [id, getListingById, currentUser, navigate]);

  if (!listing) return <div className="p-20 text-center"><Loader2 className="animate-spin mx-auto text-haven-ink"/></div>;

  const listingHasIncompleteRoom = hasIncompleteRoom(listing.rooms);
  const listingHasRoomWithoutOption = hasRoomWithoutOption(listing.rooms);

  const handleSave = async () => {
    if (listing.cleaningPolicyVersion !== CLEANING_POLICY_VERSION) { setActiveTab('GENERAL'); toast.error('Confirmez votre engagement de ménage hebdomadaire.'); return; }
    if (listingHasIncompleteRoom) {
      setActiveTab('ROOMS');
      toast.error('Renseignez le nom, le prix par nuit et la surface de chaque chambre avant d’enregistrer.');
      return;
    }
    if (listingHasRoomWithoutOption) {
      setActiveTab('ROOMS');
      setShowRoomOptionComplianceError(true);
      toast.error('Une chambre sans option n’est pas conforme au cahier des charges HAVEN.');
      return;
    }
    const hasTooFewCommonPhotos = listing.galleryUrls.length < 3;
    const missingRoomPhoto = hasMissingRoomPhoto(listing.rooms);
    if (hasTooFewCommonPhotos || missingRoomPhoto) {
      setActiveTab('PHOTOS');
      toast.error(hasTooFewCommonPhotos
        ? 'Ajoutez au moins trois photos des parties communes avant d’enregistrer.'
        : 'Ajoutez une photo pour chaque chambre avant d’enregistrer.');
      return;
    }
    const saved = savedListing.current;
    // Only an owner's own changes go back to review; an administrator's correction does not.
    // A refused listing corrected by its owner goes back to Haven's review on save.
    const resubmit = saved?.status === 'REJECTED' && listing.ownerId === currentUser?.id;
    const reviewAgain = (resubmit || Boolean(saved && needsNewReview(saved, listing))) && listing.ownerId === currentUser?.id;
    if (reviewAgain && !resubmit && !await askConfirm({ title: 'Nouvelle vérification de l’annonce', message: 'Vous modifiez les textes, les photos ou l’adresse : Haven vérifiera de nouveau l’annonce. Elle sera masquée des recherches jusqu’à validation. Les réservations existantes ne sont pas concernées.', confirmLabel: 'Enregistrer' })) return;
    setIsSaving(true);
    try {
      const optimizedListing = await optimizeListingImages(normalizeListingPhotos(listing));
      await updateListing(optimizedListing);
      const next: Listing = reviewAgain ? { ...optimizedListing, status: 'PENDING' } : optimizedListing;
      setListing(next);
      savedListing.current = next;
      toast.success(resubmit ? 'Annonce corrigée et renvoyée à Haven pour une nouvelle vérification.' : reviewAgain ? 'Modifications envoyées : l’annonce sera remise en ligne après vérification par Haven.' : 'Annonce mise à jour avec succès !');
      guideSection.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error(e);
      toast.error(userFacingErrorMessage(e));
    } finally {
      setIsSaving(false);
    }
  };

  const updateRoom = (roomId: string, updates: Partial<Room>) => {
    setListing({
      ...listing,
      rooms: listing.rooms.map(r => r.id === roomId ? { ...r, ...updates } : r)
    });
  };

  const toggleAmenity = (amenity: string) => {
    setListing({
      ...listing,
      amenities: listing.amenities.includes(amenity)
        ? listing.amenities.filter(item => item !== amenity)
        : [...listing.amenities, amenity]
    });
  };

  const addRoom = () => {
    setShowRoomOptionComplianceError(false);
    const newRoom: Room = {
      id: `r-${Date.now()}`,
      name: '',
      pricePerDay: 0,
      size: 0,
      hasPrivateBath: false,
      bedSize: 'Double',
      isAvailable: true,
      photoUrl: '',
      hasDesk: false,
      hasLock: false,
      hasWardrobe: false,
      roomPhotos: []
    };
    setListing({
      ...listing,
      rooms: [...listing.rooms, newRoom],
      totalRooms: listing.rooms.length + 1,
      availableRooms: listing.rooms.filter(room => room.isAvailable).length + 1
    });
  };

  const removeRoom = async (roomId: string) => {
    if (listing.rooms.length <= MIN_LISTING_ROOMS) {
      toast.error(`Haven publie uniquement des colocations : ${MIN_LISTING_ROOMS} chambres au minimum.`);
      return;
    }
    const roomToRemove = listing.rooms.find(room => room.id === roomId);
    if (!roomToRemove) return;
    if (!await askConfirm({ title: 'Supprimer cette chambre ?', message: `« ${roomToRemove.name || 'Cette chambre'} » sera retirée de l’annonce.`, confirmLabel: 'Supprimer', danger: true })) return;
    const remainingRooms = listing.rooms.filter(room => room.id !== roomId);
    setListing({
      ...listing,
      rooms: remainingRooms,
      totalRooms: remainingRooms.length,
      availableRooms: remainingRooms.filter(room => room.isAvailable).length
    });
  };

  const removePhoto = (index: number) => {
    const galleryUrls = listing.galleryUrls.filter((_, photoIndex) => photoIndex !== index);
    setListing({
      ...listing,
      galleryUrls,
      mainPhotoUrl: galleryUrls[0] || ''
    });
  };

  const setPrimaryPhoto = (index: number) => {
    const selectedPhoto = listing.galleryUrls[index];
    const galleryUrls = [selectedPhoto, ...listing.galleryUrls.filter((_, photoIndex) => photoIndex !== index)];
    setListing({ ...listing, galleryUrls, mainPhotoUrl: selectedPhoto });
  };

  const selectImage = (onLoad: (photo: string) => void) => {
    void pickFile('image/*').then(file => {
      if (!file) return;
      prepareImageForStorage(file).then(onLoad).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Impossible de préparer cette image.'));
    });
  };

  const addGalleryPhoto = () => {
    if (listing.galleryUrls.length >= MAX_LISTING_PHOTOS) return;
    selectImage(photo => {
      setListing(current => current ? { ...current, galleryUrls: [...current.galleryUrls, photo], mainPhotoUrl: current.mainPhotoUrl || photo } : current);
      toast.success('Photo des parties communes ajoutée.');
    });
  };

  const toggleRoomPhoto = (roomId: string) => {
    const room = listing.rooms.find(item => item.id === roomId);
    if (room?.roomPhotos?.[0] || room?.photoUrl) {
      setListing({ ...listing, rooms: listing.rooms.map(item => item.id === roomId ? { ...item, photoUrl: '', roomPhotos: [] } : item) });
      return;
    }
    selectImage(photo => {
      setListing(current => current ? { ...current, rooms: current.rooms.map(item => item.id === roomId ? { ...item, photoUrl: photo, roomPhotos: [photo] } : item) } : current);
      toast.success('Photo de la chambre ajoutée.');
    });
  };

  return (
    <div className="min-h-screen bg-haven-cream pb-32 pt-12">
      <div className="max-w-4xl mx-auto px-4 md:px-0">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:flex-wrap justify-between items-start md:items-center gap-6 mb-12">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => navigate(homePath)}
              className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center text-haven-stone hover:bg-gray-100 transition-colors shadow-premium"
            >
              <ArrowLeft size={24} />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-heading font-normal text-haven-ink">Modifier l'annonce</h1>
              <p className="text-haven-stone text-sm">Gestion rapide de votre bien : {listing.title}</p>
            </div>
          </div>
          {listing.status === 'REJECTED' && listing.ownerId === currentUser?.id && <div role="status" className="w-full rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-800 md:order-last">
            <p className="font-bold">Annonce refusée par Haven{listing.rejectionReason ? ` : ${listing.rejectionReason}` : ''}</p>
            <p className="mt-1">Corrigez votre annonce puis enregistrez : elle sera renvoyée à Haven pour une nouvelle vérification.</p>
          </div>}
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
             <Button variant="ghost" onClick={() => navigate(`/listing/${listing.id}`)} className="flex-1 md:flex-none">Aperçu</Button>
             <Button 
                onClick={handleSave} 
                disabled={isSaving}
                className="flex-1 md:flex-none gap-2 bg-haven-navy shadow-lg"
             >
                {isSaving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                Enregistrer les modifications
             </Button>
          </div>
        </div>

        {/* Tabs */}
        {/* Two by two on phones so every tab, including Disponibilités, is visible without scrolling. */}
        <div role="tablist" aria-label="Sections de l’annonce" className="mb-8 grid max-w-2xl grid-cols-2 gap-1 rounded-[1.75rem] border border-gray-100 bg-white/50 p-1.5 backdrop-blur-sm sm:flex sm:rounded-[2rem]">
           {[
             { id: 'GENERAL', label: 'Informations', icon: Info },
             { id: 'ROOMS', label: 'Chambres', icon: Bed },
             { id: 'PHOTOS', label: 'Photos', icon: Camera },
             { id: 'AVAILABILITY', label: 'Disponibilités', icon: Lock }
           ].map(tab => (
             <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex-1 shrink-0 whitespace-nowrap px-3 flex items-center justify-center gap-2 py-3 rounded-[1.75rem] sm:rounded-[1.75rem] text-sm font-bold transition-all ${activeTab === tab.id ? 'bg-white text-haven-ink shadow-premium' : 'text-haven-stone hover:text-haven-ink/70'}`}
             >
                <tab.icon size={16} />
                {tab.label}
             </button>
           ))}
        </div>

        <div className="bg-white rounded-[1.75rem] sm:rounded-[2rem] shadow-premium p-4 sm:p-8 md:p-12 border border-gray-100 animate-fade-in">
          
          {activeTab === 'AVAILABILITY' && (
            <AvailabilityBlocker listing={listing} onSaved={(target, dates) => setListing(previous => previous && (target === 'LISTING'
              ? { ...previous, blockedDates: dates }
              : { ...previous, rooms: previous.rooms.map(room => room.id === target ? { ...room, blockedDates: dates } : room) }))} />
          )}

          {activeTab === 'GENERAL' && (
            <div className="space-y-10">
               <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Nom du logement</label>
                    <input 
                      type="text" 
                      value={listing.title || ''}
                      onChange={(e) => setListing({...listing, title: e.target.value})}
                      className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Type de bien</label>
                    <div className="flex bg-gray-50 p-1.5 rounded-2xl">
                      <button onClick={() => setListing({...listing, type: 'APARTMENT'})} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all ${listing.type === 'APARTMENT' ? 'bg-white text-haven-ink shadow-sm' : 'text-haven-stone'}`}>
                        <Building size={16} /> Appartement
                      </button>
                      <button onClick={() => setListing({...listing, type: 'HOUSE'})} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all ${listing.type === 'HOUSE' ? 'bg-white text-haven-ink shadow-sm' : 'text-haven-stone'}`}>
                        <HomeIcon size={16} /> Maison
                      </button>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Forfait ménage (€ par location)</label>
                    <input 
                      type="number" 
                      value={listing.cleaningFee || 0}
                      onChange={(e) => setListing({...listing, cleaningFee: parseInt(e.target.value) || 0})}
                      className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Salles de bain</label>
                    <input
                      type="number"
                      min="1"
                      value={listing.bathrooms || 1}
                      onChange={(e) => setListing({...listing, bathrooms: Math.max(1, parseInt(e.target.value) || 1)})}
                      className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all"
                    />
                  </div>
               </div>

               <CleaningPolicyNotice audience="owner" />
               <label className="flex items-start gap-3 rounded-2xl border border-gray-200 p-5 text-sm leading-relaxed"><input type="checkbox" checked={listing.cleaningPolicyVersion === CLEANING_POLICY_VERSION} onChange={event => setListing({ ...listing, cleaningPolicyVersion: event.target.checked ? CLEANING_POLICY_VERSION : '' })} className="mt-1" />Je m’engage à faire réaliser un ménage chaque semaine, par moi-même ou par un prestataire.</label>
               <ListingPublicInfoFields value={listing} onChange={updates => setListing({ ...listing, ...updates })} />
               <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Heure d’arrivée</label>
                    <input type="time" value={listing.checkInTime || '15:00'} onChange={(e) => setListing({ ...listing, checkInTime: e.target.value })} className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all" />
                  </div>
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Heure de départ</label>
                    <input type="time" value={listing.checkOutTime || '11:00'} onChange={(e) => setListing({ ...listing, checkOutTime: e.target.value })} className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all" />
                  </div>
               </div>

               <div className="space-y-3">
                  <div>
                    <label className="text-[11px] font-bold text-haven-stone">Description détaillée</label>
                    <p className="mt-1 text-sm text-haven-stone">Décrivez votre logement en quelques phrases.</p>
                  </div>
                  <textarea 
                    rows={8}
                    value={listing.description || ''}
                    maxLength={MAX_LISTING_DESCRIPTION_LENGTH}
                    onChange={(e) => setListing({...listing, description: e.target.value})}
                    className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink leading-relaxed focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all resize-none"
                  />
                  <p className="text-right text-xs font-semibold text-haven-stone">{(listing.description || '').length} / {MAX_LISTING_DESCRIPTION_LENGTH} caractères</p>
               </div>

               <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Séjour minimum (nuits)</label>
                    <input 
                      type="number" 
                      value={listing.minStay || 0}
                      onChange={(e) => setListing({...listing, minStay: parseInt(e.target.value) || 0})}
                      className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all"
                    />
                    <label className="flex items-start gap-3 text-sm text-gray-600">
                      <input type="checkbox" checked={listing.allowGapStays !== false} onChange={event => setListing({ ...listing, allowGapStays: event.target.checked })} className="mt-1" />
                      <span>Accepter les séjours courts qui comblent exactement un trou entre deux locations (2 nuits au moins, dernier moment inclus).</span>
                    </label>
                  </div>
                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-haven-stone">Surface totale (m²)</label>
                    <input 
                      type="number" 
                      value={listing.surface || 0}
                      onChange={(e) => setListing({...listing, surface: parseInt(e.target.value) || 0})}
                      className="w-full bg-gray-50 border-none rounded-2xl px-5 py-4 text-haven-ink font-bold focus:ring-2 focus:ring-haven-navy/20 outline-none transition-all"
                    />
                  </div>
               </div>

               <div className="space-y-3">
                <p className="font-bold text-haven-ink">Réservation avec paiement direct</p>
                <p className="text-sm text-haven-stone">Le locataire paie lors de sa réservation. Le séjour est confirmé après paiement, sans validation supplémentaire de votre part.</p>
               </div>

               <div className="space-y-4">
                 <div>
                   <label className="text-[11px] font-bold text-haven-stone">Équipements et services</label>
                   <p className="mt-1 text-sm text-haven-stone">Sélectionnez les équipements disponibles dans les parties communes.</p>
                 </div>
                 <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                   {AMENITIES_LIST.map(amenity => {
                     const isSelected = listing.amenities.includes(amenity.id);
                     return (
                       <button
                         key={amenity.id}
                         type="button"
                         onClick={() => toggleAmenity(amenity.id)}
                         className={`min-h-28 p-5 border-2 rounded-3xl text-left transition-all flex flex-col gap-3 ${isSelected ? 'border-haven-navy bg-haven-navy/5 text-haven-ink shadow-sm' : 'border-gray-100 bg-gray-50 text-haven-stone hover:border-haven-navy/30'}`}
                       >
                         {amenity.icon}
                         <span className="font-bold text-xs">{amenity.id}</span>
                       </button>
                     );
                   })}
                 </div>
               </div>

               <div className="p-6 bg-haven-red/5 rounded-3xl border border-haven-red/10 flex items-start gap-4">
                  <MapPin size={24} className="text-haven-red shrink-0" />
                  <div className="space-y-1">
                    <p className="font-bold text-haven-ink">Emplacement</p>
                    <p className="text-sm text-haven-stone">L'adresse et la ville ({listing.address}, {listing.city}) ne peuvent être modifiées pour préserver l'intégrité de l'annonce. Contactez le support si besoin.</p>
                  </div>
               </div>
            </div>
          )}

          {activeTab === 'ROOMS' && (
            <div className="space-y-12">
               <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-heading font-normal text-2xl text-haven-ink">Configuration des chambres</h3>
                    <p className="mt-1 text-sm text-haven-stone">Ajoutez ou retirez des chambres, puis enregistrez vos modifications.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={addRoom} className="gap-2 self-start sm:self-auto"><Plus size={16} /> Ajouter une chambre</Button>
               </div>

               <div className="space-y-8">
                  {listing.rooms.map(room => (
                    <div key={room.id} className="relative group p-4 sm:p-8 rounded-[2rem] border border-gray-100 bg-gray-50/50 hover:bg-white hover:shadow-premium transition-all">
                       <button 
                        type="button"
                        onClick={() => removeRoom(room.id)}
                        disabled={listing.rooms.length <= MIN_LISTING_ROOMS}
                        aria-label={`Supprimer ${room.name || 'cette chambre'}`}
                        className="mb-6 ml-auto flex items-center gap-2 rounded-xl border border-red-100 bg-white px-3 py-2 text-xs font-bold text-haven-red shadow-sm transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                       >
                         <Trash2 size={16} /> <span className="hidden sm:inline">Supprimer</span>
                       </button>

                       <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
                          <div className="space-y-2 col-span-2">
                            <label className="text-[11px] font-bold text-gray-400">Nom</label>
                            <input type="text" required placeholder="Ex. Chambre Horizon" value={room.name || ''} onChange={(e) => updateRoom(room.id, { name: e.target.value })} className={`w-full bg-white rounded-xl px-4 py-3 font-bold text-haven-ink outline-none border ${!room.name.trim() ? 'border-haven-red' : 'border-gray-100'}`} />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[11px] font-bold text-gray-400">Prix / Nuit (€)</label>
                            <input type="number" required min="0.01" step="0.01" placeholder="0" value={room.pricePerDay || ''} onChange={(e) => updateRoom(room.id, { pricePerDay: parseFloat(e.target.value) || 0 })} className={`w-full bg-white rounded-xl px-4 py-3 font-bold text-haven-ink outline-none border ${room.pricePerDay <= 0 ? 'border-haven-red' : 'border-gray-100'}`} />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[11px] font-bold text-gray-400">Surface (m²)</label>
                            <input type="number" required min="1" step="1" placeholder="0" value={room.size || ''} onChange={(e) => updateRoom(room.id, { size: parseInt(e.target.value) || 0 })} className={`w-full bg-white rounded-xl px-4 py-3 font-bold text-haven-ink outline-none border ${room.size <= 0 ? 'border-haven-red' : 'border-gray-100'}`} />
                          </div>
                       </div>

                       <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
                          {[
                            { id: 'hasPrivateBath', label: 'SDB Privée', icon: Bath },
                            { id: 'hasDesk', label: 'Bureau', icon: Maximize2 },
                            { id: 'hasLock', label: 'Verrou porte', icon: Lock },
                            { id: 'hasWardrobe', label: 'Armoire/dressing', icon: WardrobeIcon }
                          ].map(opt => (
                            <button 
                              key={opt.id}
                              onClick={() => updateRoom(room.id, { [opt.id]: !((room as any)[opt.id]) })}
                              className={`flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all ${((room as any)[opt.id]) ? 'bg-haven-navy border-haven-navy text-white shadow-sm' : 'bg-white border-gray-100 text-gray-400 hover:border-haven-navy/30'}`}
                            >
                              <opt.icon size={18} />
                              <span className="text-[11px] font-bold uppercase">{opt.label}</span>
                            </button>
                          ))}
                       </div>
                       {!roomHasAtLeastOneOption(room) && <p className={`mt-4 text-sm font-semibold ${showRoomOptionComplianceError ? 'text-haven-red' : 'text-haven-stone'}`}>{showRoomOptionComplianceError ? 'Cette chambre ne dispose d’aucune option et n’est pas conforme au cahier des charges HAVEN.' : 'Cochez les options de la chambre.'}</p>}
                    </div>
                  ))}
               </div>
            </div>
          )}

          {activeTab === 'PHOTOS' && (
            <div className="space-y-10">
               <div>
                  <h3 className="font-heading font-normal text-2xl text-haven-ink mb-2">Galerie Photos</h3>
                  <p className="text-sm text-haven-stone">Gérez jusqu’à 5 photos des parties communes. La première sera la photo principale.</p>
               </div>

               <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                  {listing.galleryUrls.map((url, idx) => (
                    <div key={idx} className="aspect-[4/3] rounded-[2rem] overflow-hidden relative group border border-gray-100 shadow-premium">
                       <img src={url} className="w-full h-full object-cover" alt="" />
                       <div className="haven-photo-actions absolute inset-0 bg-haven-navy/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button onClick={() => removePhoto(idx)} className="w-10 h-10 rounded-xl bg-white text-haven-red flex items-center justify-center"><Trash2 size={20} /></button>
                          {idx !== 0 && (
                            <button onClick={() => setPrimaryPhoto(idx)} className="w-10 h-10 rounded-xl bg-white text-haven-ink flex items-center justify-center"><CheckCircle size={20} /></button>
                          )}
                       </div>
                       {idx === 0 && (
                         <div className="absolute top-4 left-4 bg-haven-red text-white text-[11px] font-bold uppercase px-2 py-1 rounded-full shadow-sm">Principal</div>
                       )}
                    </div>
                  ))}
                  {listing.galleryUrls.length < MAX_LISTING_PHOTOS && (
                    <button type="button" onClick={addGalleryPhoto} className="aspect-[4/3] rounded-[2rem] border-2 border-dashed border-gray-200 flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-haven-navy hover:text-haven-ink transition-all cursor-pointer">
                       <Plus size={24} />
                       <span className="text-[11px] font-bold uppercase">Charger une photo</span>
                    </button>
                  )}
               </div>

               <div className="pt-8 mt-8 border-t border-gray-100 space-y-5">
                  <div>
                    <h3 className="font-heading font-normal text-2xl text-haven-ink mb-2">Photos des chambres</h3>
                    <p className="text-sm text-haven-stone">Ajoutez une photo de chaque chambre.</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {listing.rooms.map(room => {
                      const roomPhoto = room.roomPhotos?.[0] || room.photoUrl;
                      return (
                        <div key={room.id} className="space-y-2">
                          <p className="px-1 text-sm font-bold text-haven-ink">{room.name || 'Chambre'}</p>
                          <button type="button" onClick={() => toggleRoomPhoto(room.id)} className={`relative aspect-[4/3] w-full rounded-[2rem] border-2 border-dashed overflow-hidden flex flex-col items-center justify-center gap-2 transition-all ${roomPhoto ? 'border-haven-navy bg-white shadow-premium' : 'border-gray-200 hover:border-haven-navy text-gray-400'}`}>
                          {roomPhoto ? (
                            <>
                              <img src={roomPhoto} alt={`Photo de ${room.name || 'la chambre'}`} className="w-full h-full object-cover" />
                              <span className="absolute inset-0 bg-haven-navy/40 opacity-0 hover:opacity-100 flex items-center justify-center text-white text-sm font-bold">Supprimer la photo</span>
                            </>
                          ) : (
                            <><Upload size={24} /><span className="text-xs">Charger une photo</span></>
                          )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {hasMissingRoomPhoto(listing.rooms) && <p className="text-sm font-semibold text-haven-red">Ajoutez une photo pour chaque chambre avant d’enregistrer.</p>}
               </div>
            </div>
          )}
        </div>
        {activeTab === 'GENERAL' && <section ref={guideSection} className="mt-8 scroll-mt-24 rounded-3xl border border-gray-100 bg-white p-6 md:p-8">
          <h2 className="font-heading text-xl font-normal text-haven-ink">{tr('Préparez le séjour de vos locataires')}</h2>
          <p className="mt-2 mb-5 text-sm leading-relaxed text-haven-stone">{tr('Complétez les accès, le Wi-Fi, le stationnement et les informations pratiques dans le guide privé du séjour.')}</p>
          <OwnerStayGuideButton listingId={listing.id} title={listing.title} />
        </section>}
      </div>
    </div>
  );
};
