import { AdminHome } from '../components/AdminHome';
import { ExportButton, Pager, ResultCount, useKeptState, usePages } from '../components/AdminListKit';
import { useEnvironment } from '../services/useEnvironment';
import { AdminNotificationsButton, AdminTaskList, useAdminInbox } from '../components/AdminInbox';
import { AdminSupport, SupportTemplates } from '../components/AdminSupport';
import { AdminListingFile } from '../components/AdminListingFile';
import { AdminMemberActions } from '../components/AdminMemberActions';
import { AdminCompliance, LegalVersions } from '../components/AdminCompliance';
import { AdminGrowth } from '../components/AdminGrowth';
import { AdminSettings } from '../components/AdminSettings';
import { AdminPeriodStats } from '../components/AdminPeriodStats';
import { ContactConversation } from '../components/ContactConversation';
import { ADMIN_ROLE_LABELS, adminRoleOf, roleCan, type AdminPermission } from '../services/adminRoles';
import { AdminPlatformFeedback } from '../components/AdminPlatformFeedback';
import { authenticatedFetch } from '../services/serverApi';
import { VerificationExceptionDialog } from '../components/VerificationExceptionDialog';

import React, { useState, useEffect } from 'react';
import { Listing, ListingStatus, UserRole, ContactRequest, Report, ReportStatus, User, UserStatus, LegalDocument, Booking, Incident, AdminAuditEntry } from '../types';
import { Button } from '../components/Button';
import { isVerificationPending, isVerificationReadyForAdminReview } from '../services/profileVerification';
import { ReportOwnerWaitDialog } from '../components/ReportOwnerWaitDialog';
import { IncidentMonitor } from '../components/IncidentMonitor';
import { AdminBookings } from '../components/AdminBookings';
import { AdminFinances } from '../components/AdminFinances';
import { AdminMonitoring } from '../components/AdminMonitoring';
import { AdminMemberFile } from '../components/AdminMemberFile';
import { AdminReportCase } from '../components/AdminReportCase';
import { AdminModeration, ListingModerationActions } from '../components/AdminModeration';
import { AdminKpis } from '../components/AdminKpis';
import { AdminAudience } from '../components/AdminAudience';
import { AdminArticles } from '../components/AdminArticles';
import { AdminListingReview } from '../components/AdminListingReview';
import { Logo } from '../components/Logo';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { onSnapshot, collection, query, orderBy } from 'firebase/firestore';
import { db } from '../firebase';
import { LifeBuoy, Users, Home, AlertTriangle, TrendingUp, CheckCircle, XCircle, Shield, Eye, FileText, MessageSquare, UserCheck, AlertCircle, Mail, Flag, Ban, Plus, Loader2, Calendar, ArrowUpDown, ChevronUp, ChevronDown, BarChart3, Newspaper } from 'lucide-react';
import { toast } from 'sonner';
import { useListings } from '../contexts/ListingContext';
import { apiService } from '../services/api';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

export const AdminDashboard: React.FC = () => {
  const { currentUser, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // The open section survives a reload and a return from another page (lot 2: no lost context).
  const [activeTab, setActiveTab] = useKeptState<'HOME' | 'SUPPORT' | 'COMPLIANCE' | 'GROWTH' | 'SETTINGS' | 'LISTINGS' | 'USERS' | 'BOOKINGS' | 'FINANCES' | 'AUDIENCE' | 'ARTICLES' | 'MONITORING' | 'MODERATION' | 'OVERVIEW' | 'CONTACTS' | 'REPORTS' | 'LEGAL' | 'INCIDENTS' | 'PLATFORM_FEEDBACK'>('section', 'HOME');
  const { listings, refreshListings, isLoading: listingsLoading } = useListings();
  const [exceptionTarget, setExceptionTarget] = useState<{ type: 'USER' | 'LISTING'; id: string; label: string; revoke: boolean } | null>(null);
  const [listingReview, setListingReview] = useState<Listing | null>(null);
  // On phones, column filters of the two big tables stay folded until asked for.
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [contactRequests, setContactRequests] = useState<ContactRequest[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [caseReportId, setCaseReportId] = useState<string | null>(null);
  const [caseBookingId, setCaseBookingId] = useState<string | null>(null);
  const [listingFileId, setListingFileId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [, setIsUsersLoading] = useState(false);
  const [, setIsContactsLoading] = useState(false);
  const [, setIsReportsLoading] = useState(false);
  const [, setIsIncidentsLoading] = useState(false);
  const [, setIsBookingsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Filters
  const [listingFilters, setListingFilters] = useKeptState('listings-filters', {
    title: '',
    city: '',
    totalRooms: '',
    ownerName: '',
    status: 'ALL' as ListingStatus | 'ALL'
  });
  const [userFilters, setUserFilters] = useKeptState('users-filters', {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    city: '',
    role: 'ALL' as UserRole | 'ALL',
    status: 'ALL' as UserStatus | 'ALL'
  });
  const [waitingReport, setWaitingReport] = useState<Report | null>(null);
  const [reportFilter, setReportFilter] = useKeptState<ReportStatus | 'ALL'>('reports-filter', 'NEW');

  // Sorting
  const [listingSort, setListingSort] = useKeptState<{ key: string; direction: 'asc' | 'desc' }>('listings-sort', { key: 'createdAt', direction: 'desc' });
  const [userSort, setUserSort] = useKeptState<{ key: string; direction: 'asc' | 'desc' }>('users-sort', { key: 'firstName', direction: 'asc' });
  
  // Staff Management State
  const isPrimaryAdmin = currentUser?.role === UserRole.ADMIN && currentUser.adminLevel === 'PRIMARY';
  
  // Legal Management State
  const [legalDocs, setLegalDocs] = useState<LegalDocument[]>([]);
  const [selectedLegalDoc, setSelectedLegalDoc] = useState<LegalDocument | null>(null);
  const [isEditingLegal, setIsEditingLegal] = useState(false);
  const [legalEditForm, setLegalEditForm] = useState<{ title: string; content: string; important?: boolean | null; summary?: string }>({ title: '', content: '' });
  const [isSavingLegal, setIsSavingLegal] = useState(false);

  // User Detail Modal State
  const [userDetailModal, setUserDetailModal] = useState<{
    isOpen: boolean;
    userId: string | null;
    user: User | null;
    listings: Listing[];
    bookings: Booking[];
    ownerBookings: Booking[];
    isLoading: boolean;
  }>({
    isOpen: false,
    userId: null,
    user: null,
    listings: [],
    bookings: [],
    ownerBookings: [],
    isLoading: false
  });

  // Document Preview Lightbox State
  const [docPreviewModal, setDocPreviewModal] = useState<{
    isOpen: boolean;
    title: string;
    url: string;
  }>({
    isOpen: false,
    title: '',
    url: ''
  });

  console.log("AdminDashboard rendering", { activeTab, isEditingLegal });

  const slugify = (text: string) => {
    return text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  };
  
  // Rejection Modal State
  const [rejectionModal, setRejectionModal] = useState<{
    isOpen: boolean;
    type: 'LISTING' | 'USER' | 'BAN';
    id: string;
    reason: string;
    error?: string;
  }>({
    isOpen: false,
    type: 'LISTING',
    id: '',
    reason: '',
    error: ''
  });

  const fetchUsers = () => {
    setIsUsersLoading(true);
    setError(null);
    
    const unsubscribe = onSnapshot(collection(db, 'users'), (snapshot) => {
      const allUsers = snapshot.docs.map(doc => doc.data() as User);
      setUsers(allUsers);
      setIsUsersLoading(false);
    }, (e: any) => {
      console.error("Error fetching users", e);
      setError("Impossible de charger la liste des utilisateurs.");
      setIsUsersLoading(false);
    });

    return unsubscribe;
  };

  const fetchContactRequests = () => {
    setIsContactsLoading(true);
    const unsubscribe = onSnapshot(collection(db, 'contact_requests'), (snapshot) => {
      const allRequests = snapshot.docs.map(doc => doc.data() as ContactRequest);
      setContactRequests(allRequests.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
      setIsContactsLoading(false);
    }, (e: any) => {
      console.error("Error fetching contact requests", e);
      setIsContactsLoading(false);
    });

    return unsubscribe;
  };

  const fetchReports = () => {
    setIsReportsLoading(true);
    const q = query(collection(db, 'reports'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const allReports = snapshot.docs.map(doc => doc.data() as Report);
      setReports(allReports);
      setIsReportsLoading(false);
    }, (e: any) => {
      console.error("Error fetching reports", e);
      setIsReportsLoading(false);
    });

    return unsubscribe;
  };

  const fetchIncidents = () => {
    setIsIncidentsLoading(true);
    const q = query(collection(db, 'incidents'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const allIncidents = snapshot.docs.map(doc => doc.data() as Incident);
      setIncidents(allIncidents);
      setIsIncidentsLoading(false);
    }, (e: any) => {
      console.error("Error fetching incidents", e);
      setIsIncidentsLoading(false);
    });

    return unsubscribe;
  };

  const fetchLegalDocs = () => {
    const unsubscribe = onSnapshot(collection(db, 'settings'), (snapshot) => {
      const docs = snapshot.docs.map(doc => doc.data() as LegalDocument);
      setLegalDocs(docs);
    });
    return unsubscribe;
  };

  const fetchBookings = () => {
    setIsBookingsLoading(true);
    const unsubscribe = onSnapshot(collection(db, 'bookings'), (snapshot) => {
      const allBookings = snapshot.docs.map(doc => doc.data() as Booking);
      setBookings(allBookings);
      setIsBookingsLoading(false);
    }, (e: any) => {
      console.error("Error fetching bookings snapshot", e);
      setIsBookingsLoading(false);
    });
    return unsubscribe;
  };

  const recordAdminAction = async (entry: Omit<AdminAuditEntry, 'id' | 'actorId' | 'actorName' | 'createdAt'>) => {
    try {
      await apiService.admin.recordAudit(entry);
    } catch (e) {
      console.error('Error recording admin audit', e);
      setError('L’action a été effectuée, mais sa traçabilité n’a pas pu être enregistrée.');
    }
  };

  useEffect(() => {
    let unsubscribeUsers: (() => void) | null = null;
    let unsubscribeContacts: (() => void) | null = null;
    let unsubscribeReports: (() => void) | null = null;
    let unsubscribeIncidents: (() => void) | null = null;
    let unsubscribeLegal: (() => void) | null = null;
    let unsubscribeBookings: (() => void) | null = null;

    if (!authLoading) {
      if (!currentUser) {
        navigate('/admin/login');
      } else if (currentUser.role !== UserRole.ADMIN) {
        navigate('/');
      }
    }
    
    if (currentUser?.role === UserRole.ADMIN) {
      // Each role loads only what it may read (the Firestore rules refuse the rest anyway).
      const role = adminRoleOf(currentUser);
      if (roleCan(role, 'members.read')) unsubscribeUsers = fetchUsers();
      if (roleCan(role, 'support.read')) { unsubscribeContacts = fetchContactRequests(); unsubscribeReports = fetchReports(); unsubscribeIncidents = fetchIncidents(); }
      unsubscribeLegal = fetchLegalDocs();
      if (roleCan(role, 'bookings.read')) unsubscribeBookings = fetchBookings();
    }

    return () => {
      if (unsubscribeUsers) unsubscribeUsers();
      if (unsubscribeContacts) unsubscribeContacts();
      if (unsubscribeReports) unsubscribeReports();
      if (unsubscribeIncidents) unsubscribeIncidents();
      if (unsubscribeLegal) unsubscribeLegal();
      if (unsubscribeBookings) unsubscribeBookings();
    };
  }, [currentUser, authLoading, navigate]);

  const getUserName = (userId: string) => {
    const user = users.find(u => u.id === userId);
    return user ? `${user.firstName} ${user.lastName}` : 'Inconnu';
  };

  const pendingListings = listings.filter(l => l.status === 'PENDING');
  const pendingUsers = users.filter(user => user.role !== UserRole.ADMIN && isVerificationPending(user));
  const pendingContacts = contactRequests.filter(c => c.status === 'NEW');

  // Sorting logic for listings
  const sortedListings = [...listings]
    .filter(l => {
      const matchesStatus = listingFilters.status === 'ALL' || l.status === listingFilters.status;
      const matchesCity = l.city.toLowerCase().includes(listingFilters.city.toLowerCase());
      const matchesTitle = l.title.toLowerCase().includes(listingFilters.title.toLowerCase());
      const matchesRooms = !listingFilters.totalRooms || l.totalRooms.toString().includes(listingFilters.totalRooms);
      const matchesOwner = getUserName(l.ownerId).toLowerCase().includes(listingFilters.ownerName.toLowerCase());
      return matchesStatus && matchesCity && matchesTitle && matchesRooms && matchesOwner;
    })
    .sort((a: any, b: any) => {
      let aValue = a[listingSort.key];
      let bValue = b[listingSort.key];

      if (listingSort.key === 'ownerName') {
        aValue = getUserName(a.ownerId);
        bValue = getUserName(b.ownerId);
      }
      
      if (aValue < bValue) return listingSort.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return listingSort.direction === 'asc' ? 1 : -1;
      return 0;
    });

  // Sorting logic for users
  const sortedUsers = [...users]
    .filter(u => {
      const matchesStatus = userFilters.status === 'ALL' || (u.status || 'PENDING') === userFilters.status;
      const matchesRole = userFilters.role === 'ALL' || u.role === userFilters.role;
      const matchesFirstName = u.firstName.toLowerCase().includes(userFilters.firstName.toLowerCase());
      const matchesLastName = u.lastName.toLowerCase().includes(userFilters.lastName.toLowerCase());
      const matchesEmail = u.email.toLowerCase().includes(userFilters.email.toLowerCase());
      const matchesPhone = (u.phone || '').toLowerCase().includes(userFilters.phone.toLowerCase());
      const matchesCity = (u.city || '').toLowerCase().includes(userFilters.city.toLowerCase());
      return matchesStatus && matchesRole && matchesFirstName && matchesLastName && matchesEmail && matchesPhone && matchesCity;
    })
    .sort((a: any, b: any) => {
      const aValue = a[userSort.key] || '';
      const bValue = b[userSort.key] || '';
      
      if (aValue < bValue) return userSort.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return userSort.direction === 'asc' ? 1 : -1;
      return 0;
    });

  const listingPages = usePages(sortedListings);
  const userPages = usePages(sortedUsers);
  const shownReports = reports.filter(r => reportFilter === 'ALL' || r.status === reportFilter);
  const reportPages = usePages(shownReports);
  const contactPages = usePages(contactRequests);

  const handleListingSort = (key: string) => {
    setListingSort(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const handleUserSort = (key: string) => {
    setUserSort(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const SortIcon = ({ sortKey, currentSort }: { sortKey: string; currentSort: { key: string; direction: 'asc' | 'desc' } }) => {
    if (currentSort.key !== sortKey) return <ArrowUpDown size={14} className="text-gray-300" />;
    return currentSort.direction === 'asc' ? <ChevronUp size={14} className="text-haven-red" /> : <ChevronDown size={14} className="text-haven-red" />;
  };
  
  const handleUpdateStatus = async (id: string, newStatus: 'APPROVED' | 'REJECTED', reason?: string) => {
    if (listingReview?.id !== id) return;
    setProcessingId(id);
    setError(null);
    try {
      const result = await apiService.listings.review(id, newStatus, newStatus === 'APPROVED', reason);
      if (result?.awaitingPayouts && typeof result.message === 'string') toast.success(result.message);
      await refreshListings();
      setListingReview(null);
      setRejectionModal({ ...rejectionModal, isOpen: false, error: '' });
    } catch (e: any) {
      console.error("Error updating status", e);
      const msg = e instanceof Error ? e.message : "Impossible de mettre à jour cette annonce.";
      setError(msg);
      if (rejectionModal.isOpen) {
        setRejectionModal(prev => ({ ...prev, error: msg }));
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleUpdateUserStatus = async (id: string, newStatus: UserStatus, reason?: string) => {
    if (newStatus === 'APPROVED') {
      const candidate = (userDetailModal.user?.id === id ? userDetailModal.user : null) || users.find(user => user.id === id);
      if (!candidate) {
        setError('Impossible de vérifier les critères du compte. Rechargez la liste des utilisateurs avant de l’approuver.');
        return;
      }
      if (candidate.role !== UserRole.ADMIN && (!userDetailModal.isOpen || userDetailModal.user?.id !== id || !identityReviewConfirmed)) {
        setError('Ouvrez la pièce d’identité et confirmez son contrôle avant de valider le profil.');
        return;
      }
      const complete = candidate && candidate.role !== UserRole.ADMIN &&
        isVerificationReadyForAdminReview(candidate);
      if (candidate && candidate.role !== UserRole.ADMIN && !complete) {
        setError('Le dossier doit être complet et transmis avant sa validation par un administrateur.');
        return;
      }
    }
    setProcessingId(id);
    setError(null);
    try {
      let changes: Partial<User> = { status: newStatus, rejectionReason: newStatus === 'APPROVED' ? undefined : reason };
      const candidate = users.find(user => user.id === id) || userDetailModal.user;
      if (newStatus === 'APPROVED' && candidate?.role !== UserRole.ADMIN) {
        changes = { ...changes, ...await apiService.users.approveProfile(id) };
      } else if (candidate?.role !== UserRole.ADMIN && (newStatus === 'REJECTED' || newStatus === 'BANNED')) {
        changes = { ...changes, ...await apiService.users.moderateProfile(id, newStatus, reason || '') };
      } else {
        await apiService.users.updateStatus(id, newStatus, reason);
        await recordAdminAction({
          action: `USER_${newStatus}`, category: 'ACCOUNT', targetType: 'USER', targetId: id,
          summary: newStatus === 'REJECTED' ? `Compte refusé : ${reason || 'motif non précisé'}` : `Statut du compte défini sur ${newStatus}.`
        });
      }
      setUsers(prev => prev.map(user => user.id === id ? { ...user, ...changes } : user));
      setUserDetailModal(prev => prev.user?.id === id
        ? { ...prev, user: { ...prev.user, ...changes } } : prev);

      setRejectionModal({ ...rejectionModal, isOpen: false, error: '' });
    } catch (e: any) {
      console.error("Error updating user status", e);
      const msg = e instanceof Error ? e.message : "Impossible de mettre à jour le profil.";
      setError(msg);
      if (rejectionModal.isOpen) {
        setRejectionModal(prev => ({ ...prev, error: msg }));
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleUpdateContactStatus = async (id: string, newStatus: ContactRequest['status']) => {
    setProcessingId(id);
    try {
      await apiService.contactRequests.updateStatus(id, newStatus);
      await recordAdminAction({ action: `CONTACT_${newStatus}`, category: 'CONTACT', targetType: 'CONTACT_REQUEST', targetId: id, summary: `Demande de contact définie sur ${newStatus}.` });
    } catch (e) {
      console.error("Error updating contact status", e);
      setError("Erreur lors de la mise à jour de la demande de contact.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleUpdateReportStatus = async (id: string, newStatus: ReportStatus, notes?: string) => {
    setProcessingId(id);
    try {
      await apiService.reports.updateStatus(id, newStatus, notes);
      setError(null);
    } catch (e) {
      console.error("Error updating report status", e);
      setError(e instanceof Error ? e.message : "Impossible de mettre à jour le signalement.");
    } finally {
      setProcessingId(null);
    }
  };

  const openRejectionModal = (type: 'LISTING' | 'USER' | 'BAN', id: string) => {
    setRejectionModal({
      isOpen: true,
      type,
      id,
      reason: '',
      error: ''
    });
  };

  const confirmRejection = () => {
    if (!rejectionModal.reason.trim()) {
      setRejectionModal(prev => ({ ...prev, error: "Veuillez saisir une justification pour le refus." }));
      return;
    }
    
    if (rejectionModal.type === 'LISTING') {
      handleUpdateStatus(rejectionModal.id, 'REJECTED', rejectionModal.reason);
    } else {
      handleUpdateUserStatus(rejectionModal.id, rejectionModal.type === 'BAN' ? 'BANNED' : 'REJECTED', rejectionModal.reason);
    }
  };

  const handleSaveLegalDoc = async () => {
    if (!selectedLegalDoc || !currentUser) return;
    setIsSavingLegal(true);
    try {
      let finalId = selectedLegalDoc.id;
      
      // Save HTML directly to support rich formatting (highlighting, sizes, etc.)
      const contentToSave = legalEditForm.content;

      // If it's a new document (temp ID), generate a real one from title
      if (finalId.startsWith('new-')) {
        if (!legalEditForm.title) {
          toast.error("Veuillez donner un titre au document.");
          setIsSavingLegal(false);
          return;
        }
        finalId = slugify(legalEditForm.title);
        
        // Check for duplicates
        if (legalDocs.some(d => d.id === finalId)) {
          finalId = `${finalId}-${Date.now().toString().slice(-4)}`;
        }
      }

      console.log("Saving legal doc:", { finalId, title: legalEditForm.title, content: contentToSave });
      // Lot 7: each save is a published version, archived on the server, with its kind of change.
      if (typeof legalEditForm.important !== 'boolean') { toast.error('Indiquez si le changement est important ou mineur.'); setIsSavingLegal(false); return; }
      const response = await authenticatedFetch('/api/admin/legal/publish', { method: 'POST', body: JSON.stringify({ id: finalId, title: legalEditForm.title, content: contentToSave, important: legalEditForm.important, summary: legalEditForm.summary || '' }) });
      const published = await response.json().catch(() => ({}));
      if (!response.ok) { toast.error(published.error || 'Publication impossible.'); setIsSavingLegal(false); return; }
      setIsEditingLegal(false);
      toast.success("Document enregistré avec succès !");
      
      // Refresh list
      const updatedDocs = await apiService.settings.getAllLegalDocuments();
      setLegalDocs(updatedDocs);
    } catch (e) {
      console.error("Error saving legal doc", e);
      toast.error("Erreur lors de l'enregistrement du document.");
    } finally {
      setIsSavingLegal(false);
    }
  };

  const startEditingLegal = (doc: LegalDocument) => {
    setSelectedLegalDoc(doc);
    // Content is now stored as HTML directly
    setLegalEditForm({ title: doc.title, content: doc.content, important: null, summary: '' });
    setIsEditingLegal(true);
  };

  const [residenceDocumentOpened, setResidenceDocumentOpened] = useState(false);
  const [residenceLabel, setResidenceLabel] = useState('');
  const [identityDocumentOpened, setIdentityDocumentOpened] = useState(false);
  const [identityReviewConfirmed, setIdentityReviewConfirmed] = useState(false);

  const openUserDetailModal = async (userId: string) => {
    setError(null);
    setIdentityDocumentOpened(false);
    setResidenceDocumentOpened(false); setResidenceLabel('');
    void authenticatedFetch(`/api/users/${encodeURIComponent(userId)}/residence`).then(async response => { if (!response.ok) return; const data = await response.json(); setResidenceLabel([data.address, data.postalCode, data.city, data.country].filter(Boolean).join(', ')); }).catch(() => {});
    setIdentityReviewConfirmed(false);
    setUserDetailModal(prev => ({ ...prev, isOpen: true, userId, isLoading: true, user: null, listings: [], bookings: [], ownerBookings: [] }));
    try {
      const userData = await apiService.users.getById(userId);
      if (userData) {
        const [userListings, userBookings, ownerBookings] = await Promise.all([
          apiService.listings.getAll().then(all => all.filter(l => l.ownerId === userId)),
          apiService.bookings.getByUserId(userId),
          apiService.bookings.getByOwnerId(userId)
        ]);
        setUserDetailModal(prev => ({
          ...prev,
          user: userData,
          listings: userListings,
          bookings: userBookings,
          ownerBookings: ownerBookings,
          isLoading: false
        }));
      }
    } catch (error) {
      console.error("Error fetching user details", error);
      toast.error("Erreur lors du chargement des détails de l'utilisateur.");
      setUserDetailModal(prev => ({ ...prev, isOpen: false, isLoading: false }));
    }
  };

  useEffect(() => {
    if (authLoading || currentUser?.role !== UserRole.ADMIN) return;
    const userId = searchParams.get('user');
    const listingId = searchParams.get('listing');
    if (!userId && !listingId) return;
    if (listingId && listingsLoading) return;
    if (userId) void openUserDetailModal(userId);
    else if (listingId) {
      const listing = listings.find(item => item.id === listingId);
      if (listing) { setError(null); setListingReview(listing); }
      else setError('Cette annonce n’est plus disponible.');
    }
    const next = new URLSearchParams(searchParams); next.delete('user'); next.delete('listing');
    setSearchParams(next, { replace: true });
  }, [authLoading, currentUser?.id, searchParams, listingsLoading, listings, setSearchParams]);

  if (authLoading || (currentUser && currentUser.role !== UserRole.ADMIN)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-haven-red"></div>
      </div>
    );
  }

  const newReports = reports.filter(r => r.status === 'NEW').length;
  // Sections grouped like a dashboard menu (side menu on a computer, grouped list on a phone).
  const myRole = adminRoleOf(currentUser);
  const environment = useEnvironment();
  const inbox = useAdminInbox();
  /** Opens a section from a tile, a task or a notification, with the filter that shows what is waiting. */
  const openSection = (section: string, fromInbox = false) => {
    if (section === 'LISTINGS') setListingFilters(prev => ({ ...prev, status: 'PENDING' }));
    if (section === 'USERS') setUserFilters(prev => ({ ...prev, status: 'PENDING' }));
    if (section === 'REPORTS' && fromInbox) setReportFilter('ALL');
    setActiveTab(section as typeof activeTab); window.scrollTo({ top: 0 });
  };
  const canIdentity = roleCan(myRole, 'identity.view');
  const allAdminTabs: { id: typeof activeTab; label: string; icon: typeof Home; group: string; count?: number }[] = [
    { id: 'HOME', label: 'Vue d’ensemble', icon: Home, group: 'Pilotage' },
    { id: 'BOOKINGS', label: 'Réservations', icon: Calendar, group: 'Pilotage' },
    { id: 'FINANCES', label: 'Finances', icon: TrendingUp, group: 'Pilotage' },
    { id: 'OVERVIEW', label: 'Stats', icon: BarChart3, group: 'Pilotage' },
    { id: 'AUDIENCE', label: 'Audience', icon: Eye, group: 'Pilotage' },
    { id: 'GROWTH', label: 'Croissance', icon: TrendingUp, group: 'Pilotage' },
    { id: 'SETTINGS', label: 'Paramètres', icon: Shield, group: 'Pilotage' },
    { id: 'LISTINGS', label: 'Annonces', icon: CheckCircle, group: 'Catalogue et membres', count: pendingListings.length },
    { id: 'USERS', label: 'Utilisateurs', icon: Users, group: 'Catalogue et membres', count: pendingUsers.length },
    { id: 'SUPPORT', label: 'Support', icon: LifeBuoy, group: 'À traiter' },
    { id: 'REPORTS', label: 'Signalements', icon: Flag, group: 'À traiter', count: newReports },
    // Owners handle stay incidents: Haven sees them here but is not notified until one becomes a report (Paul, 5 Dec 2026).
    { id: 'INCIDENTS', label: 'Incidents', icon: AlertTriangle, group: 'À traiter' },
    { id: 'CONTACTS', label: 'Contacts', icon: Mail, group: 'À traiter', count: pendingContacts.length },
    { id: 'MONITORING', label: 'Surveillance', icon: AlertCircle, group: 'À traiter' },
    { id: 'ARTICLES', label: 'Articles', icon: Newspaper, group: 'Contenu' },
    { id: 'MODERATION', label: 'Avis publiés', icon: Shield, group: 'Contenu' },
    { id: 'PLATFORM_FEEDBACK', label: 'Avis Haven', icon: MessageSquare, group: 'Contenu' },
    { id: 'LEGAL', label: 'Légal', icon: FileText, group: 'Contenu' },
    { id: 'COMPLIANCE', label: 'Conformité', icon: Shield, group: 'Contenu' },
  ];
  const TAB_PERMISSION: Partial<Record<typeof activeTab, AdminPermission>> = {
    HOME: 'admin.read', BOOKINGS: 'bookings.read', FINANCES: 'finances.read', OVERVIEW: 'stats.read', AUDIENCE: 'stats.read', GROWTH: 'stats.read', SETTINGS: 'admin.read',
    LISTINGS: 'listings.read', USERS: 'members.read', SUPPORT: 'support.read', REPORTS: 'support.read', INCIDENTS: 'support.read', CONTACTS: 'support.read',
    MONITORING: 'monitoring.read', ARTICLES: 'content.read', MODERATION: 'content.read', PLATFORM_FEEDBACK: 'content.read', LEGAL: 'content.read', COMPLIANCE: 'members.rgpd',
  };
  const adminTabs = allAdminTabs.filter(tab => roleCan(myRole, TAB_PERMISSION[tab.id] || 'governance'));
  const tabGroups = [...new Set(adminTabs.map(tab => tab.group))];

  const detailUser = userDetailModal.user;
  const canApproveDetailUser = detailUser?.role === UserRole.ADMIN || Boolean(
    detailUser && isVerificationReadyForAdminReview(detailUser) && identityReviewConfirmed
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-20 lg:flex lg:pb-0">
      {/* Computer: a dashboard side menu, grouped by kind of work, with what is waiting. */}
      <aside className="hidden lg:sticky lg:top-20 lg:flex lg:h-[calc(100dvh-5rem)] lg:w-64 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-gray-100 lg:bg-white lg:px-4 lg:py-6">
        <div className="mb-6 flex items-center gap-3 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-haven-red text-white"><Shield size={17} aria-hidden="true" /></span>
          <span className="flex-1"><span className="block font-heading text-lg leading-tight text-haven-ink">Back-office</span><span className="block text-xs text-haven-stone">Rôle : {myRole ? ADMIN_ROLE_LABELS[myRole].label : '—'}</span></span>
          <AdminNotificationsButton inbox={inbox} onOpen={section => openSection(section, true)} />
        </div>
        {environment && <p className={`mb-5 rounded-xl px-3 py-2 text-xs font-semibold ${environment.live ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{environment.label}</p>}
        <nav aria-label="Sections du back-office" className="space-y-5">
          {tabGroups.map(group => <div key={group}>
            <p className="px-3 text-[11px] font-semibold uppercase tracking-widest text-haven-stone/80">{group}</p>
            <ul className="mt-1.5 space-y-0.5">
              {adminTabs.filter(tab => tab.group === group).map(tab => <li key={tab.id}>
                <button type="button" onClick={() => setActiveTab(tab.id)} aria-current={activeTab === tab.id ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${activeTab === tab.id ? 'bg-haven-navy font-semibold text-white' : 'text-haven-ink hover:bg-gray-100'}`}>
                  <tab.icon size={16} aria-hidden="true" className={activeTab === tab.id ? 'text-white' : 'text-haven-stone'} />
                  <span className="flex-1 text-left">{tab.label}</span>
                  {tab.count ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${activeTab === tab.id ? 'bg-white text-haven-navy' : 'bg-haven-red text-white'}`}>{tab.count}</span> : null}
                </button>
              </li>)}
            </ul>
          </div>)}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
      <div className="bg-gray-900 pt-6 pb-24 md:pt-12 md:pb-32 px-4 sm:px-6 lg:hidden border-b-4 border-haven-red">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-8">
            <Link to="/" className="hidden md:block">
              <Logo className="h-10 w-auto opacity-80 hover:opacity-100 transition-opacity" white />
            </Link>
            <div className="h-10 w-px bg-white/10 hidden md:block"></div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="p-1.5 bg-haven-red rounded shadow-lg">
                  <Shield className="text-white" size={18} />
                </div>
                <h1 className="font-heading font-normal text-xl md:text-2xl text-white tracking-tight">Back-Office Admin</h1>
              </div>
              <p className="hidden md:block text-gray-500 text-xs font-medium uppercase tracking-widest">Console de Pilotage HAVEN</p>
            </div>
          </div>
          <AdminNotificationsButton inbox={inbox} tone="dark" onOpen={section => openSection(section, true)} />
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-20 lg:mt-0 lg:py-8">
        
        {environment && <p className={`mb-3 rounded-xl px-3 py-2 text-xs font-semibold lg:hidden ${environment.live ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{environment.label}</p>}
        <label className="mb-6 block lg:hidden">
          <span className="sr-only">Section du back-office</span>
          <select value={activeTab} onChange={event => setActiveTab(event.target.value as typeof activeTab)}
            className="w-full rounded-xl border border-gray-100 bg-white px-4 py-3 font-bold text-haven-ink shadow-xl shadow-black/5 outline-none">
            {tabGroups.map(group => <optgroup key={group} label={group}>
              {adminTabs.filter(tab => tab.group === group).map(tab => <option key={tab.id} value={tab.id}>{tab.label}{tab.count ? ` (${tab.count})` : ''}</option>)}
            </optgroup>)}
          </select>
        </label>

        <div className="space-y-8 animate-fade-in-up">
          
          {error && (
            <div className="bg-red-50 border border-red-100 text-red-600 p-4 rounded-2xl flex items-center gap-3 animate-shake">
              <AlertCircle size={20} />
              <p className="text-sm font-bold">{error}</p>
              <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600">
                <XCircle size={16} />
              </button>
            </div>
          )}

          {activeTab === 'HOME' && <AdminHome firstName={currentUser?.firstName} bookings={bookings} listings={listings} users={users}
            counts={{ listings: pendingListings.length, users: pendingUsers.length, reports: newReports, contacts: pendingContacts.length }}
            tasks={<AdminTaskList inbox={inbox} onOpen={section => openSection(section, true)} />}
            onOpen={section => openSection(section)} />}
          {activeTab === 'PLATFORM_FEEDBACK' && <AdminPlatformFeedback />}
          {activeTab === 'COMPLIANCE' && <AdminCompliance canGovern={myRole === 'PRINCIPAL'} />}
          {activeTab === 'GROWTH' && <AdminGrowth />}
          {activeTab === 'SETTINGS' && <AdminSettings isPrincipal={myRole === 'PRINCIPAL'} canWriteContent={roleCan(myRole, 'content.write')} canWriteMonitoring={roleCan(myRole, 'monitoring.write')} />}
          {activeTab === 'SUPPORT' && <div className="space-y-4">
            <AdminSupport myId={currentUser?.id} canWrite={roleCan(myRole, 'support.write')} onOpenMember={userId => void openUserDetailModal(userId)} onOpenReport={setCaseReportId} onOpenBooking={setCaseBookingId} />
            <SupportTemplates canWrite={roleCan(myRole, 'support.write')} />
          </div>}

          {activeTab === 'LISTINGS' && (
            <div className="space-y-6">
              <div className="bg-white rounded-3xl shadow-card border border-gray-100 overflow-hidden">
                <div className="p-4 sm:p-8 border-b border-gray-100 flex flex-wrap items-center justify-between gap-6">
                  <div>
                    <h2 className="font-heading font-normal text-2xl text-haven-ink mb-1">Gestion des annonces</h2>
                    <p className="text-gray-500 text-sm">Visualisez et gérez l'ensemble du catalogue.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 md:gap-6">
                    <div className="flex flex-wrap items-center gap-1 md:gap-2 bg-gray-50 p-1 rounded-xl border border-gray-100">
                      {(['ALL', 'DRAFT', 'PENDING', 'APPROVED', 'REJECTED'] as const).map(status => (
                        <button
                          key={status}
                          onClick={() => setListingFilters(prev => ({ ...prev, status }))}
                          className={`whitespace-nowrap px-3 md:px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                            listingFilters.status === status 
                            ? 'bg-white text-haven-ink shadow-sm border border-gray-100' 
                            : 'text-gray-400 hover:text-gray-600'
                          }`}
                        >
                          {status === 'ALL' ? 'Toutes' : status === 'DRAFT' ? 'Brouillons' : status === 'PENDING' ? 'En attente' : status === 'APPROVED' ? 'Validées' : 'Refusées'}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-baseline gap-2 md:block md:min-w-[100px] md:text-right">
                      <span className="text-xl font-bold text-haven-ink md:text-3xl">{listings.length}</span>
                      <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Annonces totales</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-8">
                  <ResultCount shown={sortedListings.length} total={listings.length} noun={['annonce', 'annonces']} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setMobileFiltersOpen(open => !open)} aria-expanded={mobileFiltersOpen}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink md:hidden">
                      {mobileFiltersOpen ? 'Masquer les filtres' : 'Filtrer et trier'}
                    </button>
                    <ExportButton filename="annonces" what="annonces" header={['Nom', 'Ville', 'Chambres', 'Propriétaire', 'Statut']} rows={sortedListings.map(item => [item.title, item.city, item.totalRooms, getUserName(item.ownerId), item.status === 'PENDING' && item.awaitingPayouts ? 'Validée, attente Stripe' : ({ DRAFT: 'Brouillon', PENDING: 'À examiner', APPROVED: 'Validée', REJECTED: 'Refusée' } as Record<string, string>)[item.status] || item.status])} />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className={`haven-table haven-table--filters haven-table--compact w-full text-left border-collapse ${mobileFiltersOpen ? 'haven-table--filters-open' : ''}`}>
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Aperçu</th>
                        <th className="p-6">
                          <div 
                            className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                            onClick={() => handleListingSort('title')}
                          >
                            Nom de la coloc <SortIcon sortKey="title" currentSort={listingSort} />
                          </div>
                          <input 
                            type="text"
                            placeholder="Filtrer..."
                            value={listingFilters.title || ''}
                            onChange={(e) => setListingFilters(prev => ({ ...prev, title: e.target.value }))}
                            className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                          />
                        </th>
                        <th className="p-6">
                          <div 
                            className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                            onClick={() => handleListingSort('city')}
                          >
                            Ville <SortIcon sortKey="city" currentSort={listingSort} />
                          </div>
                          <input 
                            type="text"
                            placeholder="Filtrer..."
                            value={listingFilters.city || ''}
                            onChange={(e) => setListingFilters(prev => ({ ...prev, city: e.target.value }))}
                            className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                          />
                        </th>
                        <th className="p-6">
                          <div 
                            className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                            onClick={() => handleListingSort('totalRooms')}
                          >
                            Chambres <SortIcon sortKey="totalRooms" currentSort={listingSort} />
                          </div>
                          <input 
                            type="text"
                            placeholder="Filtrer..."
                            value={listingFilters.totalRooms || ''}
                            onChange={(e) => setListingFilters(prev => ({ ...prev, totalRooms: e.target.value }))}
                            className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                          />
                        </th>
                        <th className="p-6">
                          <div 
                            className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                            onClick={() => handleListingSort('ownerName')}
                          >
                            Propriétaire <SortIcon sortKey="ownerName" currentSort={listingSort} />
                          </div>
                          <input 
                            type="text"
                            placeholder="Filtrer..."
                            value={listingFilters.ownerName || ''}
                            onChange={(e) => setListingFilters(prev => ({ ...prev, ownerName: e.target.value }))}
                            className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                          />
                        </th>
                        <th 
                          className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors"
                          onClick={() => handleListingSort('status')}
                        >
                          <div className="flex items-center gap-2">Statut <SortIcon sortKey="status" currentSort={listingSort} /></div>
                        </th>
                        <th className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {sortedListings.length > 0 ? listingPages.visible.map(listing => (
                        <tr key={listing.id} className="hover:bg-gray-50/50 transition-colors group">
                          <td data-label="Aperçu" className="p-6">
                            <div className="relative w-20 h-14 rounded-lg overflow-hidden shadow-sm">
                              <img src={listing.mainPhotoUrl} className="w-full h-full object-cover" alt=""/>
                            </div>
                          </td>
                          <td data-label="Nom du logement" className="p-6">
                            <div className="font-bold text-haven-ink text-sm">{listing.title}</div>
                            <div className="text-[11px] text-gray-400 font-medium">{listing.type === 'APARTMENT' ? 'Appartement' : 'Maison'}</div>
                          </td>
                          <td data-label="Ville" className="p-6">
                            <div className="text-sm text-gray-600 font-medium">{listing.city}</div>
                          </td>
                          <td data-label="Chambres" className="p-6">
                            <div className="text-sm text-haven-ink font-bold">{listing.totalRooms}</div>
                          </td>
                          <td data-label="Propriétaire" className="p-6">
                            <div className="text-sm text-gray-600 font-medium">{getUserName(listing.ownerId)}</div>
                          </td>
                          <td data-label="Statut" className="p-6">
                            <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                              listing.status === 'DRAFT' ? 'bg-orange-50 text-orange-700 border-orange-100' :
                              listing.status === 'PENDING' && listing.awaitingPayouts ? 'bg-green-50 text-green-700 border-green-100' :
                              listing.status === 'PENDING' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                              listing.status === 'APPROVED' ? 'bg-green-50 text-green-600 border-green-100' :
                              'bg-red-50 text-red-600 border-red-100'
                            }`}>
                              {listing.status === 'ARCHIVED' ? 'Archivée' : listing.status === 'DRAFT' ? 'À compléter' : listing.status === 'PENDING' && listing.awaitingPayouts ? 'Validée · attente Stripe' : listing.status === 'PENDING' ? 'À examiner' : listing.status === 'APPROVED' ? 'Validée' : 'Refusée'}
                            </span>
                            {listing.suspendedByHaven && <span className="mt-1 block text-[11px] font-semibold text-haven-red">Suspendue par Haven</span>}
                          </td>
                          <td data-label="Actions" className="p-6">
                            <div className="flex flex-wrap items-center gap-2">
                              <button 
                                onClick={() => { setError(null); setListingReview(listing); }}
                                className="p-2 text-gray-400 hover:text-haven-ink hover:bg-gray-100 rounded-lg transition-all"
                                title="Examiner l’annonce"
                              >
                                <Eye size={16} />
                              </button>
                              <button type="button" onClick={() => setListingFileId(listing.id)} className="min-h-9 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-haven-ink hover:bg-gray-50">Fiche</button>
                              <ListingModerationActions listing={listing} />
                            </div>
                          </td>
                        </tr>
                      )) : (
                        <tr>
                          <td colSpan={7} className="p-20 text-center">
                            <Home size={48} className="text-gray-200 mx-auto mb-4"/>
                            <p className="text-gray-500 font-medium">Aucune annonce ne correspond à vos critères.</p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pager {...listingPages} />
              </div>
            </div>
          )}

          {activeTab === 'USERS' && (
             <div className="space-y-6">
               <div className="bg-white rounded-3xl shadow-card border border-gray-100 overflow-hidden">
                 <div className="p-4 sm:p-8 border-b border-gray-100 flex flex-wrap items-center justify-between gap-6">
                    <div>
                      <h2 className="font-heading font-normal text-2xl text-haven-ink mb-1">Gestion des utilisateurs</h2>
                      <p className="text-gray-500 text-sm">Gérez les comptes et les accès à la plateforme.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 md:gap-6">
                      <div className="flex flex-wrap items-center gap-2 md:gap-4">
                        <div className="flex flex-wrap items-center gap-1 md:gap-2 bg-gray-50 p-1 rounded-xl border border-gray-100">
                          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'BANNED'] as const).map(status => (
                            <button
                              key={status}
                              onClick={() => setUserFilters(prev => ({ ...prev, status }))}
                              className={`whitespace-nowrap px-3 md:px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                                userFilters.status === status 
                                ? 'bg-white text-haven-ink shadow-sm border border-gray-100' 
                                : 'text-gray-400 hover:text-gray-600'
                              }`}
                            >
                              {status === 'ALL' ? 'Tous' : status === 'PENDING' ? 'En attente' : status === 'APPROVED' ? 'Approuvés' : status === 'REJECTED' ? 'Refusés' : 'Bannis'}
                            </button>
                          ))}
                        </div>
                        <select 
                          value={userFilters.role}
                          onChange={(e) => setUserFilters(prev => ({ ...prev, role: e.target.value as any }))}
                          className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-2 text-xs font-bold text-haven-ink outline-none focus:border-haven-red transition-all"
                        >
                          <option value="ALL">Tous les rôles</option>
                          <option value={UserRole.TENANT}>Locataires</option>
                          <option value={UserRole.OWNER}>Propriétaires</option>
                          <option value={UserRole.ADMIN}>Administrateurs</option>
                        </select>
                      </div>
                      <div className="flex items-baseline gap-2 md:block md:min-w-[100px] md:text-right">
                        <span className="text-xl font-bold text-haven-ink md:text-3xl">{users.length}</span>
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Inscrits totaux</p>
                      </div>
                    </div>
                 </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-8">
                    <ResultCount shown={sortedUsers.length} total={users.length} noun={['membre', 'membres']} />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => setMobileFiltersOpen(open => !open)} aria-expanded={mobileFiltersOpen}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink md:hidden">
                        {mobileFiltersOpen ? 'Masquer les filtres' : 'Filtrer et trier'}
                      </button>
                      <ExportButton filename="membres" what="membres" header={['Prénom', 'Nom', 'E-mail', 'Téléphone', 'Ville', 'Rôle', 'Statut', 'Inscrit le']} rows={sortedUsers.map(item => [item.firstName, item.lastName, item.email, item.phone, item.city, item.role, item.status || 'PENDING', (item.createdAt || '').slice(0, 10)])} />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className={`haven-table haven-table--filters haven-table--compact w-full text-left border-collapse ${mobileFiltersOpen ? 'haven-table--filters-open' : ''}`}>
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Profil</th>
                          <th className="p-6">
                            <div 
                              className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                              onClick={() => handleUserSort('firstName')}
                            >
                              Prénom <SortIcon sortKey="firstName" currentSort={userSort} />
                            </div>
                            <input 
                              type="text"
                              placeholder="Filtrer..."
                              value={userFilters.firstName || ''}
                              onChange={(e) => setUserFilters(prev => ({ ...prev, firstName: e.target.value }))}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                            />
                          </th>
                          <th className="p-6">
                            <div 
                              className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                              onClick={() => handleUserSort('lastName')}
                            >
                              Nom <SortIcon sortKey="lastName" currentSort={userSort} />
                            </div>
                            <input 
                              type="text"
                              placeholder="Filtrer..."
                              value={userFilters.lastName || ''}
                              onChange={(e) => setUserFilters(prev => ({ ...prev, lastName: e.target.value }))}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                            />
                          </th>
                          <th className="p-6">
                            <div 
                              className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                              onClick={() => handleUserSort('email')}
                            >
                              Email <SortIcon sortKey="email" currentSort={userSort} />
                            </div>
                            <input 
                              type="text"
                              placeholder="Filtrer..."
                              value={userFilters.email || ''}
                              onChange={(e) => setUserFilters(prev => ({ ...prev, email: e.target.value }))}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                            />
                          </th>
                          <th className="p-6">
                            <div 
                              className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                              onClick={() => handleUserSort('phone')}
                            >
                              Téléphone <SortIcon sortKey="phone" currentSort={userSort} />
                            </div>
                            <input 
                              type="text"
                              placeholder="Filtrer..."
                              value={userFilters.phone || ''}
                              onChange={(e) => setUserFilters(prev => ({ ...prev, phone: e.target.value }))}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                            />
                          </th>
                          <th className="p-6">
                            <div 
                              className="text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors flex items-center gap-2 mb-2"
                              onClick={() => handleUserSort('city')}
                            >
                              Ville <SortIcon sortKey="city" currentSort={userSort} />
                            </div>
                            <input 
                              type="text"
                              placeholder="Filtrer..."
                              value={userFilters.city || ''}
                              onChange={(e) => setUserFilters(prev => ({ ...prev, city: e.target.value }))}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] outline-none focus:border-haven-red transition-all"
                            />
                          </th>
                          <th 
                            className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors"
                            onClick={() => handleUserSort('role')}
                          >
                            <div className="flex items-center gap-2">Rôle <SortIcon sortKey="role" currentSort={userSort} /></div>
                          </th>
                          <th 
                            className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest cursor-pointer hover:text-haven-ink transition-colors"
                            onClick={() => handleUserSort('status')}
                          >
                            <div className="flex items-center gap-2">Statut <SortIcon sortKey="status" currentSort={userSort} /></div>
                          </th>
                          <th className="p-6 text-[11px] font-bold text-gray-400 uppercase tracking-widest">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {sortedUsers.length > 0 ? userPages.visible.map(user => (
                          <tr key={user.id} className="hover:bg-gray-50/50 transition-colors group">
                            <td data-label="Profil" className="p-6">
                              <img src={user.avatarUrl} className="w-10 h-10 rounded-full object-cover border border-gray-100" alt=""/>
                            </td>
                            <td data-label="Prénom" className="p-6">
                              <div className="font-bold text-haven-ink text-sm">{user.firstName}</div>
                            </td>
                            <td data-label="Nom" className="p-6">
                              <div className="font-bold text-haven-ink text-sm">{user.lastName}</div>
                            </td>
                            <td data-label="E-mail" className="p-6">
                              <div className="text-sm text-gray-500">{user.email}</div>
                            </td>
                            <td data-label="Téléphone" className="p-6">
                              <div className="text-sm text-gray-500">{user.phone || '-'}</div>
                            </td>
                            <td data-label="Ville" className="p-6">
                              <div className="text-sm text-gray-500">{user.city || '-'}</div>
                            </td>
                            <td data-label="Rôle" className="p-6">
                              <span className="text-sm text-gray-600 whitespace-nowrap">
                                {user.role === UserRole.ADMIN ? 'Admin' : user.role === UserRole.OWNER ? 'Propriétaire' : 'Locataire'}
                              </span>
                            </td>
                            <td data-label="Statut" className="p-6">
                              <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                                (user.status || 'PENDING') === 'APPROVED' ? 'bg-green-50 text-green-600 border-green-100' :
                                (user.status || 'PENDING') === 'PENDING' ? (user.verificationSubmittedAt ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-orange-50 text-orange-700 border-orange-100') :
                                'bg-red-50 text-red-600 border-red-100'
                              }`}>
                                {(user.status || 'PENDING') === 'PENDING' && user.role !== UserRole.ADMIN
                                  ? user.verificationSubmittedAt ? 'À examiner' : 'À compléter'
                                  : user.status === 'BANNED' ? 'Banni' : user.status === 'SUSPENDED' ? 'Suspendu' : user.status === 'REJECTED' ? 'Refusé' : user.status === 'APPROVED' ? 'Validé' : 'En attente'}
                              </span>
                            </td>
                            <td data-label="Actions" className="p-6">
                              <div className="flex items-center gap-2">
                                <button 
                                  onClick={() => openUserDetailModal(user.id)}
                                  className="p-2 text-gray-400 hover:text-haven-ink hover:bg-gray-100 rounded-lg transition-all"
                                  title="Détails"
                                >
                                  <Eye size={16} />
                                </button>

                              </div>
                            </td>
                          </tr>
                        )) : (
                          <tr>
                            <td colSpan={9} className="p-20 text-center">
                              <Users size={48} className="text-gray-200 mx-auto mb-4"/>
                              <p className="text-gray-500 font-medium">Aucun utilisateur trouvé.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pager {...userPages} />
               </div>
             </div>
          )}

          {activeTab === 'REPORTS' && (
            <div className="space-y-6">
              <div className="bg-white rounded-3xl shadow-card border border-gray-100 p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 bg-gray-50 p-1 rounded-xl border border-gray-100">
                  {(['ALL', 'NEW', 'INVESTIGATING', 'WAITING_OWNER', 'RESOLVED', 'DISMISSED'] as const).map(status => (
                    <button
                      key={status}
                      onClick={() => setReportFilter(status)}
                      className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                        reportFilter === status 
                        ? 'bg-white text-haven-ink shadow-sm border border-gray-100' 
                        : 'text-gray-400 hover:text-gray-600'
                      }`}
                    >
                      {status === 'ALL' ? 'Tous' : status === 'NEW' ? 'Nouveaux' : status === 'INVESTIGATING' ? 'En cours' : status === 'WAITING_OWNER' ? 'En attente du propriétaire' : status === 'RESOLVED' ? 'Résolus' : 'Classés'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-3xl shadow-card border border-gray-100 overflow-hidden">
                <div className="p-4 sm:p-8 border-b border-gray-100">
                  <h2 className="font-heading font-normal text-2xl text-haven-ink mb-1">Signalements & Modération</h2>
                  <p className="text-gray-500 text-sm">Gérez les signalements effectués par les utilisateurs.</p>
                </div>

                {shownReports.length > 0 ? (
                  <div className="divide-y divide-gray-100">
                    {reportPages.visible.map(report => (
                      <div key={report.id} className="p-4 sm:p-8 hover:bg-gray-50 transition-colors">
                        <div className="flex flex-col lg:flex-row gap-8">
                          <div className="flex-1">
                            <div className="flex justify-between items-start mb-4">
                              <div className="flex items-center gap-3">
                                <div className={`p-2 rounded-lg ${
                                  report.targetType === 'USER' ? 'bg-blue-50 text-blue-600' :
                                  report.targetType === 'LISTING' ? 'bg-haven-red/5 text-haven-red' :
                                  'bg-amber-50 text-amber-600'
                                }`}>
                                  {report.targetType === 'USER' ? <Users size={20}/> : 
                                   report.targetType === 'LISTING' ? <Home size={20}/> : 
                                   <AlertTriangle size={20}/>}
                                </div>
                                <div>
                                  <h3 className="font-bold text-lg text-haven-ink">
                                    Signalement {report.targetType === 'USER' ? 'Utilisateur' : 
                                               report.targetType === 'LISTING' ? 'Annonce' : 
                                               report.targetType === 'MESSAGE' ? 'Message' : 'Technique'}
                                  </h3>
                                  <p className="text-xs text-gray-400">
                                    Raison: <span className="font-bold text-gray-600 uppercase tracking-tight">{report.supportCategory || report.reason}</span> • {new Date(report.timestamp).toLocaleString('fr-FR')}
                                  </p>
                                </div>
                              </div>
                              <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                                report.status === 'NEW' ? 'bg-red-50 text-red-600 border-red-100' :
                                report.status === 'WAITING_OWNER' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                                report.status === 'INVESTIGATING' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                'bg-green-50 text-green-600 border-green-100'
                              }`}>
                                {report.status === 'NEW' ? 'Nouveau' : report.status === 'INVESTIGATING' ? 'En cours' : report.status === 'WAITING_OWNER' ? 'En attente du propriétaire' : report.status === 'RESOLVED' ? 'Résolu' : 'Classé'}
                              </span>
                            </div>
                            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 mb-4">
                              <p className="text-sm text-gray-600 italic">"{report.description}"</p>
                              {report.photos?.map((photo, index) => <img key={index} src={photo} alt={`Pièce jointe du signalement ${index + 1}`} className="mt-3 max-h-64 rounded-xl object-contain"/>)}
                              {report.listingId && <button className="mt-3 text-sm font-bold text-haven-red" onClick={() => navigate(`/listing/${report.listingId}`)}>Voir le logement concerné</button>}
                              {report.ownerMessage && <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50 p-4"><p className="text-sm text-gray-700">{report.ownerMessage}</p>{report.waitingOwnerSince && <p className="mt-2 text-xs text-gray-500">Mis en attente le {new Date(report.waitingOwnerSince).toLocaleString('fr-FR')}</p>}{report.ownerReviewDate && <p className="mt-1 text-xs text-gray-500">Réexamen prévu le {new Date(`${report.ownerReviewDate}T12:00:00`).toLocaleDateString('fr-FR')} · suivi manuel</p>}</div>}
                              {report.incidentId && <p className="mt-2 text-xs font-semibold text-haven-ink">Incident lié : {report.incidentId}</p>}
                              {report.bookingId && <p className="mt-2 text-xs text-gray-500">Réservation : {report.bookingId}</p>}
                            </div>
                            <div className="flex items-center gap-4 text-xs text-gray-400">
                              <span>Reporter ID: <span className="font-mono">{report.reporterId}</span></span>
                              <span>Target ID: <span className="font-mono">{report.targetId}</span></span>
                            </div>
                          </div>
                          <div className="flex flex-col gap-2 lg:w-48">
                            <Button size="sm" onClick={() => setCaseReportId(report.id)}>Ouvrir le dossier</Button>
                            {report.incidentId && !['RESOLVED', 'DISMISSED'].includes(report.status) && <Button variant="outline" size="sm" disabled={processingId === report.id} onClick={() => setWaitingReport(report)}>{report.status === 'WAITING_OWNER' ? 'Ajuster l’attente' : 'Laisser le propriétaire gérer'}</Button>}
                            {(report.status === 'NEW' || report.status === 'WAITING_OWNER') && (
                              <Button 
                                size="sm" 
                                className="bg-amber-600 hover:bg-amber-700 text-white"
                                onClick={() => handleUpdateReportStatus(report.id, 'INVESTIGATING')}
                                disabled={processingId === report.id}
                              >
                                {report.status === 'WAITING_OWNER' ? 'Reprendre l’examen' : 'Enquêter'}
                              </Button>
                            )}
                            {report.status !== 'RESOLVED' && report.status !== 'DISMISSED' && (
                              <>
                                <Button 
                                  size="sm" 
                                  className="bg-green-600 hover:bg-green-700 text-white"
                                  onClick={() => handleUpdateReportStatus(report.id, 'RESOLVED')}
                                  disabled={processingId === report.id}
                                >
                                  Marquer Résolu
                                </Button>
                                <Button 
                                  size="sm" 
                                  variant="outline"
                                  className="text-gray-500"
                                  onClick={() => handleUpdateReportStatus(report.id, 'DISMISSED')}
                                  disabled={processingId === report.id}
                                >
                                  Classer sans suite
                                </Button>
                              </>
                            )}
                            <Button 
                              size="sm" 
                              variant="outline"
                              onClick={() => {
                                if (report.targetType === 'LISTING') navigate(`/listing/${report.targetId}`);
                                else if (report.targetType === 'USER') navigate(`/profile/${report.targetId}`);
                              }}
                            >
                              <Eye size={14} className="mr-2"/> Voir la cible
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  <Pager {...reportPages} />
                  </div>
                ) : (
                  <div className="p-20 text-center flex flex-col items-center">
                    <Flag size={64} className="text-gray-200 mb-6"/>
                    <h3 className="font-bold text-xl text-gray-800">Aucun signalement à traiter.</h3>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'CONTACTS' && (
            <div className="bg-white rounded-3xl shadow-card border border-gray-100 overflow-hidden">
              <div className="p-4 sm:p-8 border-b border-gray-100">
                <h2 className="font-heading font-normal text-2xl text-haven-ink mb-2">Messages à Haven</h2>
                <p className="text-gray-500 text-sm">Avis, suggestions, dysfonctionnements du site, questions et réclamations sur le service Haven. Les problèmes liés aux séjours sont suivis dans Incidents et Signalements.</p>
              </div>

              {contactRequests.length > 0 ? (
                <div className="divide-y divide-gray-100">
                  {contactPages.visible.map(request => (
                    <div key={request.id} className="p-4 sm:p-8 hover:bg-gray-50 transition-colors">
                      <div className="flex flex-col lg:flex-row gap-8">
                        <div className="flex-1">
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <div className="flex items-center gap-3 mb-1">
                                <h3 className="font-bold text-xl text-haven-ink">{request.subject}</h3>
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                                  request.status === 'NEW' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                  request.status === 'IN_PROGRESS' ? 'bg-blue-50 text-blue-600 border-blue-100' :
                                  'bg-green-50 text-green-600 border-green-100'
                                }`}>
                                  {request.status === 'NEW' ? 'Nouveau' : request.status === 'IN_PROGRESS' ? 'En cours' : 'Résolu'}
                                </span>
                              </div>
                              <p className="text-gray-500 text-sm flex items-center gap-2">
                                <span className="font-bold text-haven-ink">{request.name}</span>
                                <span>•</span>
                                <span>{request.email}</span>
                                <span>•</span>
                                <span>{request.phone}</span>
                              </p>
                            </div>
                            <p className="text-xs text-gray-400">
                              {new Date(request.timestamp).toLocaleString('fr-FR')}
                            </p>
                          </div>
                          <ContactConversation request={request} canReply={roleCan(myRole, 'support.write')} />
                        </div>
                        <div className="flex flex-col gap-3 shrink-0 lg:w-48">
                          {request.status === 'NEW' && (
                            <Button 
                              size="sm" 
                              className="bg-blue-600 hover:bg-blue-700 text-white"
                              onClick={() => handleUpdateContactStatus(request.id, 'IN_PROGRESS')}
                              disabled={processingId === request.id}
                            >
                              Prendre en charge
                            </Button>
                          )}
                          {request.status !== 'RESOLVED' && (
                            <Button 
                              size="sm" 
                              className="bg-green-600 hover:bg-green-700 text-white"
                              onClick={() => handleUpdateContactStatus(request.id, 'RESOLVED')}
                              disabled={processingId === request.id}
                            >
                              Marquer comme résolu
                            </Button>
                          )}
                          {request.status === 'RESOLVED' && (
                            <div className="flex items-center justify-center gap-2 text-green-600 font-bold text-sm py-2">
                              <CheckCircle size={16} />
                              Traité
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                <Pager {...contactPages} />
                </div>
              ) : (
                <div className="p-20 text-center flex flex-col items-center">
                  <Mail size={64} className="text-gray-200 mb-6"/>
                  <h3 className="font-bold text-xl text-gray-800">Aucune demande de contact.</h3>
                </div>
              )}
            </div>
          )}

          {activeTab === 'BOOKINGS' && (
            <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
              <AdminBookings bookings={bookings} listings={listings} users={users} onOpenCase={setCaseBookingId} />
            </div>
          )}

          {activeTab === 'FINANCES' && (
            <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
              <AdminFinances bookings={bookings} listings={listings} users={users} canGovern={myRole === 'PRINCIPAL'} />
            </div>
          )}

          {activeTab === 'MONITORING' && (
            <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
              <AdminMonitoring />
            </div>
          )}

          {activeTab === 'MODERATION' && (
            <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
              <AdminModeration listings={listings} users={users} />
            </div>
          )}

          {activeTab === 'INCIDENTS' && (
            <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8">
              <IncidentMonitor incidents={incidents} listings={listings} users={users} />
            </div>
          )}


          {activeTab === 'LEGAL' && (
            <div className="space-y-8">
              <LegalVersions />
              <div className="bg-white rounded-3xl shadow-card border border-gray-100 p-4 sm:p-8">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="font-heading font-normal text-2xl text-haven-ink mb-1">Documents Légaux</h2>
                    <p className="text-gray-500 text-sm">Gérez les conditions générales et politiques de confidentialité.</p>
                  </div>
                  <Button 
                    onClick={() => {
                      console.log("Nouveau Document button clicked - simple flow");
                      startEditingLegal({
                        id: `new-${Date.now()}`,
                        title: '',
                        content: '',
                        lastUpdated: new Date().toISOString()
                      });
                    }}
                    className="bg-haven-red text-white px-8 py-4 text-sm"
                    size="md"
                  >
                    <Plus size={20} className="mr-2" /> Nouveau document
                  </Button>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {legalDocs.length > 0 ? legalDocs.map(doc => (
                    <div key={doc.id} className="bg-gray-50 rounded-2xl border border-gray-100 p-6 hover:shadow-md transition-all group">
                      <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-white rounded-xl shadow-sm text-haven-ink">
                          <FileText size={24} />
                        </div>
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest bg-white px-2 py-1 rounded-md border border-gray-100">
                          ID: {doc.id}
                        </span>
                      </div>
                      <h3 className="font-bold text-lg text-haven-ink mb-2">{doc.title}</h3>
                      <p className="text-xs text-gray-400 mb-6">
                        Mis à jour le {new Date(doc.lastUpdated).toLocaleDateString()}
                      </p>
                      <div className="flex gap-2">
                        <Button 
                          variant="secondary" 
                          size="sm" 
                          fullWidth
                          onClick={() => startEditingLegal(doc)}
                        >
                          Modifier
                        </Button>
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => window.open(`/#/legal/${doc.id}`, '_blank')}
                        >
                          <Eye size={16} />
                        </Button>
                      </div>
                    </div>
                  )) : (
                    <div className="col-span-full py-20 text-center text-gray-400 italic bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                      Aucun document légal configuré.
                    </div>
                  )}
                </div>
              </div>

              {isEditingLegal && (
                <div className="bg-white rounded-3xl shadow-card border border-gray-100 p-4 sm:p-8 animate-fade-in-up">
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="font-heading font-normal text-xl text-haven-ink">
                      {selectedLegalDoc?.id.startsWith('new-') ? "Nouveau document" : `Édition : ${selectedLegalDoc?.title || selectedLegalDoc?.id}`}
                    </h3>
                    <div className="flex gap-3">
                      <Button variant="outline" size="sm" onClick={() => setIsEditingLegal(false)}>Annuler</Button>
                      <Button 
                        className="bg-haven-navy text-white" 
                        size="sm" 
                        onClick={handleSaveLegalDoc}
                        disabled={isSavingLegal}
                      >
                        {isSavingLegal ? <Loader2 className="animate-spin" size={16}/> : "Enregistrer"}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-8">
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-widest ml-1">Titre du document</label>
                      <input 
                        type="text"
                        value={legalEditForm.title || ''}
                        onChange={(e) => setLegalEditForm({ ...legalEditForm, title: e.target.value })}
                        className="w-full px-6 py-4 bg-gray-50 border border-gray-100 rounded-2xl outline-none focus:border-haven-red transition-all text-xl font-bold text-haven-ink"
                        placeholder="Ex. : Conditions générales de vente"
                      />
                    </div>
                    <fieldset className="space-y-3 rounded-2xl border border-gray-100 p-4">
                      <legend className="px-1 text-[11px] font-bold uppercase tracking-widest text-gray-400">Type de changement</legend>
                      <label className="flex items-start gap-2 text-sm text-haven-ink"><input type="radio" name="legal-kind" className="mt-1" checked={legalEditForm.important === true} onChange={() => setLegalEditForm({ ...legalEditForm, important: true })} /><span><strong>Important</strong> : les membres concernés devront accepter la nouvelle version avant de réserver ou de publier.</span></label>
                      <label className="flex items-start gap-2 text-sm text-haven-ink"><input type="radio" name="legal-kind" className="mt-1" checked={legalEditForm.important === false} onChange={() => setLegalEditForm({ ...legalEditForm, important: false })} /><span><strong>Mineur</strong> (correction, précision) : les membres en sont simplement informés.</span></label>
                      <textarea value={legalEditForm.summary || ''} onChange={event => setLegalEditForm({ ...legalEditForm, summary: event.target.value })} rows={3} maxLength={1000} placeholder="Résumé des changements montré aux membres (obligatoire pour un changement important)" className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
                      <p className="text-xs text-gray-500">Chaque enregistrement est archivé comme une version, consultable dans Conformité, avec qui l’a acceptée.</p>
                    </fieldset>
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-widest ml-1">Contenu du document</label>
                      <div className="bg-gray-50 rounded-2xl overflow-hidden border border-gray-100 focus-within:border-haven-red transition-all">
                        <style>{`
                          .quill-editor .ql-container {
                            font-family: 'Inter Variable', 'Inter', ui-sans-serif, system-ui, -apple-system, sans-serif !important;
                            font-size: 16px;
                          }
                          .quill-editor .ql-editor {
                            min-height: 500px;
                          }
                          /* Hide font selection if it somehow appears */
                          .ql-font { display: none !important; }
                        `}</style>
                        <ReactQuill 
                          theme="snow"
                          value={legalEditForm.content}
                          onChange={(content) => setLegalEditForm({ ...legalEditForm, content })}
                          className="quill-editor bg-white"
                          modules={{
                            toolbar: [
                              ['bold', 'italic'],
                              [{ 'size': ['small', false, 'large', 'huge'] }],
                              [{ 'background': [] }], // Surlignage
                              [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                              ['link'],
                              ['clean'] // User didn't ask for it but it's very useful to reset formatting
                            ],
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'AUDIENCE' && <AdminAudience listings={listings} />}
          {activeTab === 'ARTICLES' && <AdminArticles />}
          {activeTab === 'OVERVIEW' && <AdminKpis bookings={bookings} listings={listings} />}
          {activeTab === 'OVERVIEW' && <AdminPeriodStats />}
          {activeTab === 'OVERVIEW' && (() => {
            // Stats Calculations
            const nonCancelledBookings = bookings.filter(b => b.status !== 'CANCELLED');
            const totalProcessed = nonCancelledBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0);
            const platformCommissions = nonCancelledBookings.reduce((sum, b) => sum + (b.platformFee || 0), 0);
            
            const totalRoomsCount = listings
              .filter(l => l.status === 'APPROVED')
              .reduce((sum, l) => sum + (l.rooms?.length || 0), 0);
              
            // Rooms occupied tonight (a paid stay covering today), not every booking ever confirmed.
            const tonight = new Date().toISOString().slice(0, 10);
            const occupiedRooms = new Set(bookings.filter(b => (b.status === 'CONFIRMED' || b.status === 'COMPLETED') && b.paymentStatus === 'PAID' && b.startDate <= tonight && b.endDate > tonight).map(b => `${b.listingId}_${b.roomId}`)).size;
            const occupancyRate = totalRoomsCount > 0 
              ? Math.round((occupiedRooms / totalRoomsCount) * 100) 
              : 0;

            const pendingCount = bookings.filter(b => b.status === 'PENDING').length;
            const confirmedCount = bookings.filter(b => b.status === 'CONFIRMED').length;
            const completedCount = bookings.filter(b => b.status === 'COMPLETED').length;
            const cancelledCount = bookings.filter(b => b.status === 'CANCELLED').length;
            
            const cityMap: Record<string, number> = {};
            listings.forEach(l => {
              const bCount = bookings.filter(b => b.listingId === l.id && b.status !== 'CANCELLED').length;
              if (bCount > 0) {
                cityMap[l.city] = (cityMap[l.city] || 0) + bCount;
              }
            });
            
            const cityStats = Object.entries(cityMap)
              .map(([name, count]) => ({ name, count }))
              .sort((a, b) => b.count - a.count)
              .slice(0, 5);

            const monthNames = ["Jan", "Fév", "Mar", "Avr", "Mai", "Jun", "Jul", "Aoû", "Sep", "Oct", "Nov", "Déc"];
            const monthlyStatsMap: Record<string, number> = {};
            
            const dStr = new Date();
            for (let i = 5; i >= 0; i--) {
              const mIdx = (dStr.getMonth() - i + 12) % 12;
              monthlyStatsMap[monthNames[mIdx]] = 0;
            }
            
            nonCancelledBookings.forEach(b => {
              if (b.createdAt) {
                const bDate = new Date(b.createdAt);
                const bMonth = monthNames[bDate.getMonth()];
                if (bMonth in monthlyStatsMap) {
                  monthlyStatsMap[bMonth] += b.platformFee || 0;
                }
              }
            });

            const monthlyRevenueData = Object.entries(monthlyStatsMap).map(([month, amount]) => ({
              month,
              amount: Math.round(amount)
            }));

            const maxMonthlyAmount = Math.max(...monthlyRevenueData.map(v => v.amount), 100);

            return (
              <div className="space-y-10 animate-fade-in">
                {/* 1. Bento Grid - Quantitative Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-6">
                  {/* Card 1: Users */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl">
                        <Users size={20} />
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Utilisateurs</span>
                    </div>
                    <div className="text-4xl font-heading font-normal text-haven-ink">{users.length}</div>
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-haven-stone">
                      <span className="font-bold text-green-600">{users.filter(u => u.status === 'APPROVED').length} active</span> • {pendingUsers.length} à examiner
                    </div>
                  </div>

                  {/* Card 2: Listings */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-3 bg-haven-red/5 text-haven-red rounded-2xl">
                        <Home size={20} />
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Chambres en Coloc</span>
                    </div>
                    <div className="text-4xl font-heading font-normal text-haven-ink">{totalRoomsCount}</div>
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-haven-stone">
                      <span className="font-bold text-haven-red">{listings.length} propriétés</span> dans {new Set(listings.map(l => l.city)).size} villes
                    </div>
                  </div>

                  {/* Card 3: Bookings */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl">
                        <Calendar size={20} />
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Réservations</span>
                    </div>
                    <div className="text-4xl font-heading font-normal text-haven-ink">{bookings.length}</div>
                    <div className="flex items-center gap-1.5 mt-2 text-xs text-haven-stone">
                      <span className="font-bold text-green-600">{confirmedCount + completedCount} confirmées</span> • {pendingCount} en attente
                    </div>
                  </div>

                  {/* Card 4: Occ Rate */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-3 bg-teal-50 text-teal-600 rounded-2xl">
                          <CheckCircle size={20} />
                        </div>
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Taux d'occupation</span>
                      </div>
                      <span className="font-heading font-normal text-lg text-teal-600">{occupancyRate}%</span>
                    </div>
                    <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden mb-2">
                      <div className="bg-teal-600 h-2.5 rounded-full transition-all duration-1000" style={{ width: `${occupancyRate}%` }}></div>
                    </div>
                    <p className="text-xs text-haven-stone">{occupiedRooms} chambre{occupiedRooms > 1 ? 's' : ''} occupée{occupiedRooms > 1 ? 's' : ''} ce soir / {totalRoomsCount} au total</p>
                  </div>

                  {/* Card 5: Finance Volume */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl">
                        <TrendingUp size={20} />
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Volume Financier</span>
                    </div>
                    <div className="text-4xl font-heading font-normal text-haven-ink">{totalProcessed.toLocaleString('fr-FR')} €</div>
                    <p className="text-xs text-haven-stone mt-2">Transit sécurisé Stripe (cartes + comptes)</p>
                  </div>

                  {/* Card 6: Commission Revenues */}
                  <div className="bg-white p-6 rounded-3xl shadow-card border border-gray-100 lg:col-span-2 bg-gradient-to-tr from-green-50 to-emerald-50/50 border-green-100">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-3 bg-green-600 text-white rounded-2xl shadow-md shadow-green-600/10">
                        <TrendingUp size={20} />
                      </div>
                      <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-widest">Revenus commissions (15%)</span>
                    </div>
                    <div className="text-4xl font-heading font-normal text-emerald-950">{platformCommissions.toLocaleString('fr-FR')} €</div>
                    <p className="text-xs text-emerald-700 mt-2 font-bold mb-1">Marge brute accumulée HAVEN</p>
                  </div>
                </div>

                {/* 2. Visual Graphs & Charts */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left Graph: Commissions evolution */}
                  <div className="bg-white p-5 sm:p-10 rounded-[2rem] border border-gray-100 shadow-premium lg:col-span-7 flex flex-col justify-between">
                    <div>
                      <h3 className="font-heading font-normal text-2xl text-haven-ink leading-none mb-1">Marges brutes récoltées (15%)</h3>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-8">Évolution mensuelle des commissions</p>
                    </div>

                    <div className="flex items-end justify-between h-64 px-4 pt-6 pb-2 border-b border-gray-100">
                      {monthlyRevenueData.map((data, idx) => {
                        const heightPercent = Math.max(8, Math.round((data.amount / maxMonthlyAmount) * 100));
                        return (
                          <div key={idx} className="flex flex-col items-center flex-1 group relative">
                            {/* Hover Tooltip */}
                            <div className="absolute -top-12 bg-gray-900 text-white text-[11px] px-3 py-1.5 rounded-xl opacity-0 group-hover:opacity-100 transition-all pointer-events-none whitespace-nowrap shadow-xl z-20">
                              <span className="font-bold">{data.amount.toLocaleString('fr-FR')} €</span> de frais
                            </div>
                            {/* Bar styling */}
                            <div 
                              className="w-12 bg-haven-navy rounded-t-xl group-hover:bg-haven-red transition-all cursor-pointer relative shadow-inner overflow-hidden"
                              style={{ height: `${heightPercent}%` }}
                            >
                              <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent"></div>
                            </div>
                            <span className="text-xs text-haven-stone font-bold mt-4">{data.month}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Graphics: Distribution & Active regions */}
                  <div className="lg:col-span-5 space-y-8">
                    {/* Progress distribution */}
                    <div className="bg-white p-4 sm:p-8 rounded-[2rem] border border-gray-100 shadow-premium space-y-6">
                      <div>
                        <h4 className="font-heading font-normal text-xl text-haven-ink leading-none mb-1">États des Réservations</h4>
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Répartition sectorielle globale</p>
                      </div>

                      <div className="space-y-4 pt-2">
                        {[
                          { label: 'Confirmées', count: confirmedCount, color: 'bg-green-600', text: 'text-green-600' },
                          { label: 'Terminées', count: completedCount, color: 'bg-blue-600', text: 'text-blue-600' },
                          { label: 'En attente', count: pendingCount, color: 'bg-amber-500', text: 'text-amber-500' },
                          { label: 'Annulées', count: cancelledCount, color: 'bg-red-500', text: 'text-red-500' }
                        ].map((item, idx) => {
                          const percent = bookings.length > 0 ? Math.round((item.count / bookings.length) * 100) : 0;
                          return (
                            <div key={idx} className="space-y-1.5">
                              <div className="flex justify-between text-xs font-bold text-haven-ink">
                                <span>{item.label}</span>
                                <span className={item.text}>{item.count} ({percent}%)</span>
                              </div>
                              <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                                <div className={`${item.color} h-2 rounded-full`} style={{ width: `${percent}%` }}></div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active cities */}
                    <div className="bg-white p-4 sm:p-8 rounded-[2rem] border border-gray-100 shadow-premium space-y-6">
                      <div>
                        <h4 className="font-heading font-normal text-xl text-haven-ink leading-none mb-1">Top villes</h4>
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Activité locative par ville</p>
                      </div>

                      <div className="space-y-4">
                        {cityStats.length > 0 ? (
                          cityStats.map((city, idx) => {
                            const totalCleanBookings = bookings.filter(b => b.status !== 'CANCELLED').length;
                            const share = totalCleanBookings > 0 ? Math.round((city.count / totalCleanBookings) * 100) : 0;
                            return (
                              <div key={idx} className="flex justify-between items-center text-xs pb-3 border-b border-gray-50 last:border-0 last:pb-0">
                                <span className="font-bold text-haven-ink">{city.name}</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-gray-400 font-medium">{city.count} réservation(s)</span>
                                  <span className="bg-teal-50 text-teal-700 px-2 py-0.5 font-bold uppercase text-[11px] rounded">{share}%</span>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-center py-6 text-xs text-gray-400 font-bold">
                            Aucune réservation active pour le moment
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Session Debug block */}
                <div className="bg-gray-950 rounded-[2rem] p-5 sm:p-10 text-white shadow-premium relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-5 sm:p-12 opacity-10">
                    <Shield size={200} />
                  </div>
                  <div className="relative z-10">
                    <h3 className="font-heading font-normal text-2xl mb-8 flex items-center gap-3">
                      <Shield className="text-haven-red" /> Informations administrateur et mode de réservation
                    </h3>
                    <div className="grid md:grid-cols-2 gap-12">
                      <div className="space-y-6">
                        <div className="flex justify-between items-center py-3 border-b border-white/10 text-sm">
                          <span className="text-gray-400">UID Super-Admin</span>
                          <span className="font-mono text-xs">{currentUser?.id}</span>
                        </div>
                        <div className="flex justify-between items-center py-3 border-b border-white/10 text-sm">
                          <span className="text-gray-400">Rôle de Session</span>
                          <span className="bg-haven-red px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest">{currentUser?.role}</span>
                        </div>
                        <div className="flex justify-between items-center py-3 border-b border-white/10 text-sm">
                          <span className="text-gray-400">Email</span>
                          <span className="text-sm">{currentUser?.email}</span>
                        </div>
                      </div>
                      <div className="space-y-6 text-sm">
                        <div className="flex justify-between items-center py-3 border-b border-white/10">
                          <span className="text-gray-400">Session Firebase</span>
                          <span className="text-green-400 font-bold">ACTIVE (TEMPS RÉEL)</span>
                        </div>
                        <div className="flex justify-between items-center py-3 border-b border-white/10">
                          <span className="text-gray-400">Règles Firestore</span>
                          <span className="text-green-400 font-bold">SÉCURISÉES (ABAC)</span>
                        </div>
                        <div className="flex justify-between items-center py-3 border-b border-white/10">
                          <span className="text-gray-400">Horloge du serveur</span>
                          <span>{new Date().toLocaleTimeString('fr-FR')}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {exceptionTarget && <VerificationExceptionDialog targetType={exceptionTarget.type} targetId={exceptionTarget.id} label={exceptionTarget.label} revoke={exceptionTarget.revoke}
        onClose={() => setExceptionTarget(null)} onSaved={update => {
          if (exceptionTarget.type === 'USER') {
            setUsers(previous => previous.map(user => user.id === exceptionTarget.id ? { ...user, ...update, rejectionReason: undefined } : user));
            setUserDetailModal(previous => previous.user?.id === exceptionTarget.id ? { ...previous, user: { ...previous.user, ...update, rejectionReason: undefined } } : previous);
          } else {
            setListingReview(previous => previous?.id === exceptionTarget.id ? { ...previous, ...update, rejectionReason: undefined } : previous);
            void refreshListings();
          }
          setExceptionTarget(null);
        }} />}
      {waitingReport && <ReportOwnerWaitDialog key={waitingReport.id} report={waitingReport} onClose={() => setWaitingReport(null)} />}
      {listingReview && <AdminListingReview key={listingReview.id} listing={listingReview}
        ownerName={getUserName(listingReview.ownerId)} processing={processingId === listingReview.id} error={error}
        onClose={() => setListingReview(null)}
        onApprove={() => void handleUpdateStatus(listingReview.id, 'APPROVED')}
        onReject={() => openRejectionModal('LISTING', listingReview.id)}
        onEdit={() => navigate(`/owner/edit/${listingReview.id}`)}
        onException={isPrimaryAdmin ? () => setExceptionTarget({ type: 'LISTING', id: listingReview.id, label: listingReview.title, revoke: Boolean(listingReview.verificationException) }) : undefined} />}

      {/* Rejection Modal */}
      {rejectionModal.isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-haven-navy/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
            <div className="p-4 sm:p-8 border-b border-gray-100 bg-gray-50">
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mb-6">
                <AlertTriangle size={32} />
              </div>
              <h3 className="text-2xl font-heading font-normal text-haven-ink mb-2">{rejectionModal.type === 'BAN' ? 'Justifier le bannissement' : 'Justifier le refus'}</h3>
              <p className="text-gray-500 text-sm">
                Veuillez expliquer votre décision concernant {rejectionModal.type === 'LISTING' ? "cette annonce" : "ce compte"}. Ce message sera visible par l'utilisateur.
              </p>
            </div>
            <div className="p-4 sm:p-8 space-y-6">
              {rejectionModal.error && (
                <div className="p-3 bg-red-50 border border-red-100 text-red-600 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={14} />
                  {rejectionModal.error}
                </div>
              )}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-haven-stone uppercase tracking-widest ml-1">Motif de la décision</label>
                <textarea 
                  value={rejectionModal.reason || ''}
                  onChange={(e) => setRejectionModal({ ...rejectionModal, reason: e.target.value })}
                  placeholder="Ex: Photos de mauvaise qualité, informations manquantes, profil incomplet..."
                  className="w-full px-4 py-4 bg-gray-50 rounded-2xl border border-gray-100 outline-none focus:border-haven-red h-32 resize-none transition-all"
                />
              </div>
              <div className="flex gap-4">
                <Button 
                  variant="outline" 
                  fullWidth 
                  onClick={() => setRejectionModal({ ...rejectionModal, isOpen: false })}
                >
                  Annuler
                </Button>
                <Button 
                  className="bg-haven-red hover:bg-red-700 text-white" 
                  fullWidth
                  onClick={confirmRejection}
                  disabled={processingId !== '' && processingId !== null}
                >
                  {processingId ? <Loader2 className="animate-spin" size={18}/> : rejectionModal.type === 'BAN' ? "Bannir le compte" : "Confirmer le refus"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Detail Modal */}
      {caseReportId && <AdminReportCase reportId={caseReportId} onClose={() => setCaseReportId(null)} onOpenMember={userId => void openUserDetailModal(userId)}
        onStatus={async (status, note) => { await apiService.reports.updateStatus(caseReportId, status, note || undefined); }}
        onOpenFinances={() => { setCaseReportId(null); setActiveTab('FINANCES'); }} />}
      {listingFileId && <AdminListingFile listingId={listingFileId} users={users} canWrite={roleCan(myRole, 'listings.write')} onClose={() => setListingFileId(null)} onOpenBooking={id => { setListingFileId(null); setCaseBookingId(id); }} onOpenMember={userId => void openUserDetailModal(userId)} />}
      {caseBookingId && <AdminReportCase key={caseBookingId} bookingId={caseBookingId} bookings={bookings} listings={listings} users={users} onOpenBooking={setCaseBookingId} onClose={() => setCaseBookingId(null)} onOpenMember={userId => void openUserDetailModal(userId)}
        onOpenFinances={() => { setCaseBookingId(null); setActiveTab('FINANCES'); }} />}
      {userDetailModal.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-haven-navy/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-4xl max-h-[90dvh] overflow-hidden flex flex-col animate-scale-in">
            <div className="p-4 sm:p-8 border-b border-gray-100 bg-gray-50 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-haven-navy text-white rounded-2xl">
                  <Users size={24} />
                </div>
                <div>
                  <h3 className="text-2xl font-heading font-normal text-haven-ink">Fiche Utilisateur</h3>
                  <p className="text-gray-500 text-sm">Détails complets, locations et demandes.</p>
                </div>
              </div>
              <button 
                onClick={() => setUserDetailModal({ ...userDetailModal, isOpen: false })}
                className="p-2 hover:bg-gray-200 rounded-full transition-colors"
              >
                <XCircle size={24} className="text-gray-400" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-8 custom-scrollbar">
              {error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}
              {userDetailModal.isLoading ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <Loader2 className="animate-spin text-haven-red mb-4" size={48} />
                  <p className="text-gray-500 font-medium">Chargement des données...</p>
                </div>
              ) : userDetailModal.user ? (
                <div className="space-y-10">
                  {/* Basic Info */}
                  <div className="grid md:grid-cols-3 gap-8">
                    <div className="flex flex-col items-center text-center p-6 bg-gray-50 rounded-3xl border border-gray-100">
                      <img 
                        src={userDetailModal.user.avatarUrl} 
                        alt="" 
                        className="w-32 h-32 rounded-full object-cover border-4 border-white shadow-lg mb-4"
                      />
                      <h4 className="font-bold text-xl text-haven-ink mb-1">
                        {userDetailModal.user.firstName} {userDetailModal.user.lastName}
                      </h4>
                      <p className="text-sm text-gray-500 mb-4">{userDetailModal.user.email}</p>
                      <div className="flex flex-wrap justify-center gap-2 mb-6">
                        <span className="text-sm text-gray-600 self-center">
                          {userDetailModal.user.role === UserRole.ADMIN ? 'Admin' : userDetailModal.user.role === UserRole.OWNER ? 'Propriétaire' : 'Locataire'}
                        </span>
                        <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                          (userDetailModal.user.status || 'PENDING') === 'APPROVED' ? 'bg-green-50 text-green-600 border-green-100' :
                          (userDetailModal.user.status || 'PENDING') === 'PENDING' ? (userDetailModal.user.verificationSubmittedAt ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-orange-50 text-orange-700 border-orange-100') :
                          'bg-red-50 text-red-600 border-red-100'
                        }`}>
                          {(userDetailModal.user.status || 'PENDING') === 'PENDING' && userDetailModal.user.role !== UserRole.ADMIN
                            ? userDetailModal.user.verificationSubmittedAt ? 'À examiner' : 'À compléter'
                            : userDetailModal.user.status === 'BANNED' ? 'Banni' : userDetailModal.user.status === 'SUSPENDED' ? 'Suspendu' : userDetailModal.user.status === 'REJECTED' ? 'Refusé' : userDetailModal.user.status === 'APPROVED' ? 'Validé' : 'En attente'}
                        </span>
                      </div>

                      <div className="flex flex-col gap-2 w-full">
                        {userDetailModal.user.verificationException && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Dérogation de test : {userDetailModal.user.verificationException.reason}</p>}
                        {isPrimaryAdmin && userDetailModal.user.role !== UserRole.ADMIN && <Button variant="outline" className="text-xs text-amber-700" onClick={() => setExceptionTarget({ type: 'USER', id: userDetailModal.user!.id, label: `${userDetailModal.user!.firstName} ${userDetailModal.user!.lastName}`, revoke: Boolean(userDetailModal.user!.verificationException) })}>{userDetailModal.user.verificationException ? 'Retirer la dérogation de test' : 'Validation exceptionnelle (test)'}</Button>}
                        {(userDetailModal.user.status || 'PENDING') !== 'APPROVED' && (
                          <Button 
                            className="bg-green-600 hover:bg-green-700 text-white text-xs py-2"
                            onClick={() => handleUpdateUserStatus(userDetailModal.user!.id, 'APPROVED')}
                            disabled={processingId === userDetailModal.user.id || !canApproveDetailUser}
                          >
                            {processingId === userDetailModal.user.id ? <Loader2 className="animate-spin" size={14}/> : <UserCheck size={14} className="mr-2"/>}
                            Valider le profil
                          </Button>
                        )}
                        {!canApproveDetailUser && userDetailModal.user.role !== UserRole.ADMIN && (
                          <p className="text-xs leading-relaxed text-amber-700 bg-amber-50 rounded-xl p-3">
                            Vérifiez le dossier transmis et contrôlez la pièce d’identité avant de valider le profil.
                          </p>
                        )}
                        {userDetailModal.user.status === 'PENDING' && (
                          <Button variant="outline" className="text-orange-700 border-orange-100 text-xs py-2"
                            onClick={() => openRejectionModal('USER', userDetailModal.user!.id)} disabled={processingId === userDetailModal.user.id}>
                            Refuser le dossier
                          </Button>
                        )}
                        {(userDetailModal.user.status || 'PENDING') !== 'BANNED' && (
                          <Button 
                            variant="outline"
                            className="text-red-600 border-red-100 text-xs py-2"
                            onClick={() => openRejectionModal('BAN', userDetailModal.user!.id)}
                            disabled={processingId === userDetailModal.user.id}
                          >
                            <Ban size={14} className="mr-2"/> Bannir
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 space-y-6">
                      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
                        <div className="p-4 bg-white border border-gray-100 rounded-2xl">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Membre depuis</span>
                          <span className="font-bold text-haven-ink">
                            {userDetailModal.user.createdAt ? new Date(userDetailModal.user.createdAt).toLocaleDateString() : 'N/A'}
                          </span>
                        </div>
                        <div className="p-4 bg-white border border-gray-100 rounded-2xl">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Date de naissance</span>
                          <span className="font-bold text-haven-ink">
                            {userDetailModal.user.birthDate ? new Date(`${userDetailModal.user.birthDate}T00:00:00`).toLocaleDateString('fr-FR') : 'Non renseignée'}
                          </span>
                        </div>
                        <div className="p-4 bg-white border border-gray-100 rounded-2xl">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Adresse e-mail</span>
                          <span className="font-bold text-haven-ink break-all">{userDetailModal.user.email || 'Non renseignée'}</span>
                          <span className={`block mt-1 text-xs font-bold ${userDetailModal.user.emailVerified ? 'text-green-600' : 'text-amber-600'}`}>
                            {userDetailModal.user.emailVerified ? 'Confirmée' : 'À confirmer'}
                          </span>
                        </div>
                        <div className="p-4 bg-white border border-gray-100 rounded-2xl">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Téléphone</span>
                          <span className="font-bold text-haven-ink">{userDetailModal.user.phone || 'Non renseigné'}</span>
                          <span className={`block mt-1 text-xs font-bold ${userDetailModal.user.phone ? 'text-gray-500' : 'text-amber-600'}`}>
                            {userDetailModal.user.phone ? 'Numéro renseigné' : 'Numéro manquant'}
                          </span>
                        </div>
                        <div className="p-4 bg-white border border-gray-100 rounded-2xl xl:col-span-2">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Vérification d’identité</span>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className={`font-bold ${userDetailModal.user.identityVerified ? 'text-green-600' : 'text-amber-600'}`}>
                              {userDetailModal.user.identityVerified ? `Validée${userDetailModal.user.idVerifiedAt ? ` le ${new Date(userDetailModal.user.idVerifiedAt).toLocaleDateString('fr-FR')}` : ''}` : 'En attente de contrôle'}
                            </span>

                          </div>
                          {userDetailModal.user.status !== 'APPROVED' && userDetailModal.user.role !== UserRole.ADMIN && (
                            <label className="mt-3 flex items-start gap-2 text-sm text-gray-700">
                              <input type="checkbox" className="mt-1" checked={identityReviewConfirmed} disabled={!identityDocumentOpened || !residenceDocumentOpened}
                                onChange={event => setIdentityReviewConfirmed(event.target.checked)} />
                              J’ai contrôlé la pièce d’identité et le justificatif de domicile : identité, date de naissance et adresse concordent.
                            </label>
                          )}
                          <p className="mt-2 text-xs text-gray-500">Ouvrez les deux justificatifs ci-dessous et comparez-les aux informations déclarées avant validation.</p>
                          {userDetailModal.user.role !== UserRole.ADMIN && (
                            <p className="mt-2 text-xs font-semibold text-gray-600">
                              {userDetailModal.user.verificationSubmittedAt
                                ? `Dossier transmis le ${new Date(userDetailModal.user.verificationSubmittedAt).toLocaleDateString('fr-FR')}`
                                : 'Dossier pas encore transmis par le membre'}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="p-6 bg-white border border-gray-100 rounded-2xl">
                        <h5 className="font-bold text-haven-ink mb-2">Bio</h5>
                        <p className="text-sm text-gray-600 italic">
                          {userDetailModal.user.bio || "Aucune bio renseignée."}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-gray-100 bg-white p-5"><h4 className="font-bold text-haven-ink">Domicile déclaré</h4><p className="mt-2 text-sm text-gray-600">{residenceLabel || 'Non renseigné'}</p></div>
                  {/* Documents Section */}
                  <div className="space-y-4">
                    <h4 className="font-heading font-normal text-xl text-haven-ink flex items-center gap-2">
                      <Shield size={20} className="text-haven-red" /> Justificatifs du dossier
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                      {[
                        { key: 'idCard', label: `${({ ID_CARD: 'Carte d’identité', RESIDENCE_PERMIT: 'Titre de séjour', PASSPORT: 'Passeport' } as Record<string, string>)[userDetailModal.user?.documents?.idDocumentType || ''] || 'Pièce d\'identité'}${userDetailModal.user?.documents?.idDocumentType === 'PASSPORT' ? '' : ' · recto'}` },
                        ...(userDetailModal.user?.documents?.idDocumentType && userDetailModal.user.documents.idDocumentType !== 'PASSPORT' ? [{ key: 'idCardBack', label: 'Verso' }] : []),
                        { key: 'proofOfAddress', label: 'Justificatif de domicile' },
                      ].map(doc => {
                        const url = canIdentity ? userDetailModal.user?.documents?.[doc.key as keyof typeof userDetailModal.user.documents] : undefined;
                        return (
                          <div key={doc.key} className="p-4 bg-gray-50 rounded-2xl border border-gray-100 flex flex-col items-center justify-center text-center">
                            <FileText size={24} className={url ? "text-haven-ink mb-2" : "text-gray-300 mb-2"} />
                            <p className="text-xs font-bold text-haven-ink mb-2">{doc.label}</p>
                            {url ? (
                              <Button variant="outline" size="sm" onClick={() => {
                                if (doc.key === 'idCardBack') {
                                  void authenticatedFetch(`/api/users/${userDetailModal.user!.id}/identity-document-back`).then(async response => { if (!response.ok) throw new Error('Verso indisponible.'); const data = await response.json(); setDocPreviewModal({ isOpen: true, title: 'Pièce d’identité · verso', url: data.dataUrl }); }).catch(() => toast.error('Impossible de charger le verso.'));
                                } else if (doc.key === 'proofOfAddress') {
                                  void authenticatedFetch(`/api/users/${userDetailModal.user!.id}/proof-of-address`).then(async response => { if (!response.ok) throw new Error('Justificatif indisponible.'); const data = await response.json(); setResidenceDocumentOpened(true); setDocPreviewModal({ isOpen: true, title: doc.label, url: data.dataUrl }); }).catch(() => toast.error('Impossible de charger le justificatif de domicile.'));
                                } else {
                                  // The front is served by the server, which checks the role and logs the opening.
                                  void authenticatedFetch(`/api/users/${userDetailModal.user!.id}/identity-document`).then(async response => { if (!response.ok) throw new Error('Pièce indisponible.'); const data = await response.json(); setIdentityDocumentOpened(true); setDocPreviewModal({ isOpen: true, title: doc.label, url: data.dataUrl }); }).catch(() => toast.error('Impossible de charger la pièce d’identité.'));
                                }
                              }}>
                                Voir
                              </Button>
                            ) : (
                              <span className="text-[11px] text-gray-400 uppercase font-bold tracking-widest italic">{!canIdentity && userDetailModal.user?.documents?.[doc.key as keyof typeof userDetailModal.user.documents] ? 'Réservé aux rôles Principal et Opérations' : 'Non fourni'}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Listings (if owner) */}
                  {userDetailModal.user.role === UserRole.OWNER && (
                    <div className="space-y-4">
                      <h4 className="font-heading font-normal text-xl text-haven-ink flex items-center gap-2">
                        <Home size={20} className="text-haven-red" /> Annonces ({userDetailModal.listings.length})
                      </h4>
                      {userDetailModal.listings.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {userDetailModal.listings.map(listing => (
                            <div key={listing.id} className="flex items-center gap-4 p-4 bg-gray-50 rounded-2xl border border-gray-100">
                              <img src={listing.mainPhotoUrl} className="w-16 h-16 rounded-xl object-cover" alt=""/>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-haven-ink truncate text-sm">{listing.title}</p>
                                <p className="text-xs text-gray-400">{listing.city} • {listing.rooms[0]?.pricePerDay || 0}€/nuit</p>
                              </div>
                              <Button variant="outline" size="sm" onClick={() => window.open(`/#/listing/${listing.id}`, '_blank')}>
                                <Eye size={14} />
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-gray-400 italic">Aucune annonce créée.</p>
                      )}
                    </div>
                  )}

                  {/* Bookings as Tenant */}
                  <div className="space-y-4">
                    <h4 className="font-heading font-normal text-xl text-haven-ink flex items-center gap-2">
                      <Calendar size={20} className="text-haven-red" /> Demandes de location ({userDetailModal.bookings.length})
                    </h4>
                    {userDetailModal.bookings.length > 0 ? (
                      <div className="space-y-3">
                        {userDetailModal.bookings.map(booking => (
                          <div key={booking.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                            <div className="flex items-center gap-4">
                              <div className="p-2 bg-white rounded-lg shadow-sm">
                                <FileText size={18} className="text-haven-ink" />
                              </div>
                              <div>
                                <p className="font-bold text-haven-ink text-sm">Réservation #{booking.id.slice(-6)}</p>
                                <p className="text-xs text-gray-400">Du {new Date(booking.startDate).toLocaleDateString()} au {new Date(booking.endDate).toLocaleDateString()}</p>
                              </div>
                            </div>
                            <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                              booking.status === 'CONFIRMED' ? 'bg-green-50 text-green-600 border-green-100' :
                              booking.status === 'PENDING' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                              'bg-red-50 text-red-600 border-red-100'
                            }`}>
                              {booking.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-400 italic">Aucune demande effectuée.</p>
                    )}
                  </div>

                  {/* Received Bookings (if owner) */}
                  {userDetailModal.user.role === UserRole.OWNER && (
                    <div className="space-y-4">
                      <h4 className="font-heading font-normal text-xl text-haven-ink flex items-center gap-2">
                        <MessageSquare size={20} className="text-haven-red" /> Demandes reçues ({userDetailModal.ownerBookings.length})
                      </h4>
                      {userDetailModal.ownerBookings.length > 0 ? (
                        <div className="space-y-3">
                          {userDetailModal.ownerBookings.map(booking => (
                            <div key={booking.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                              <div className="flex items-center gap-4">
                                <div className="p-2 bg-white rounded-lg shadow-sm">
                                  <UserCheck size={18} className="text-haven-ink" />
                                </div>
                                <div>
                                  <p className="font-bold text-haven-ink text-sm">Tenant ID: {booking.tenantId.slice(-6)}</p>
                                  <p className="text-xs text-gray-400">Total: {booking.totalPrice}€</p>
                                </div>
                              </div>
                              <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-widest border ${
                                booking.status === 'CONFIRMED' ? 'bg-green-50 text-green-600 border-green-100' :
                                booking.status === 'PENDING' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                'bg-red-50 text-red-600 border-red-100'
                              }`}>
                                {booking.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-gray-400 italic">Aucune demande reçue.</p>
                      )}
                    </div>
                  )}
                  {userDetailModal.user.role !== UserRole.ADMIN && <AdminMemberActions userId={userDetailModal.user.id} status={userDetailModal.user.status} suspendedUntil={(userDetailModal.user as { suspendedUntil?: string }).suspendedUntil} canWrite={roleCan(myRole, 'members.write')} />}
                  <AdminMemberFile userId={userDetailModal.user.id} />
                </div>
              ) : (
                <div className="text-center py-20 text-gray-400 italic">
                  Utilisateur introuvable.
                </div>
              )}
            </div>
            
            <div className="p-4 sm:p-8 border-t border-gray-100 bg-gray-50 shrink-0">
              <Button 
                variant="primary" 
                fullWidth 
                onClick={() => setUserDetailModal({ ...userDetailModal, isOpen: false })}
              >
                Fermer la fiche
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Lightbox */}
      {docPreviewModal.isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-haven-navy/80 backdrop-blur-md animate-fade-in">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-3xl max-h-[90dvh] overflow-hidden flex flex-col animate-scale-in border border-white/10">
            <div className="p-6 border-b border-gray-100 bg-gray-50 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-haven-navy text-white rounded-xl">
                  <FileText size={18} />
                </div>
                <div>
                  <h3 className="text-lg font-heading font-normal text-haven-ink">{docPreviewModal.title}</h3>
                  <p className="text-gray-400 text-xs">Aperçu du justificatif</p>
                </div>
              </div>
              <button 
                onClick={() => setDocPreviewModal({ isOpen: false, title: '', url: '' })}
                className="p-1.5 hover:bg-gray-200 rounded-full transition-colors flex items-center justify-center"
              >
                <XCircle size={20} className="text-gray-400 hover:text-gray-600" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-6 bg-haven-navy/[0.02] flex items-center justify-center min-h-[300px]">
              {docPreviewModal.url.startsWith('data:image/') || docPreviewModal.url.includes('unsplash.com') || docPreviewModal.url.match(/\.(jpeg|jpg|gif|png|webp)/i) ? (
                <img 
                  src={docPreviewModal.url} 
                  className="max-h-[60vh] max-w-full rounded-2xl object-contain shadow-md border border-gray-100" 
                  alt="" 
                />
              ) : docPreviewModal.url.startsWith('data:application/pdf') ? (
                <iframe 
                  src={docPreviewModal.url} 
                  className="w-full h-[60vh] rounded-2xl border border-gray-200 shadow-md"
                  title="PDF Viewer"
                />
              ) : (
                <div className="text-center p-4 sm:p-8 space-y-4">
                  <div className="w-16 h-16 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mx-auto">
                    <FileText size={32} />
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-haven-ink">Prévisualisation non disponible</p>
                    <p className="text-xs text-gray-500">Le document n'est pas au format image ou PDF standard de manière brute, vous pouvez le télécharger.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => window.open(docPreviewModal.url, '_blank')}>
                    Ouvrir dans un nouvel onglet
                  </Button>
                </div>
              )}
            </div>

            <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3 shrink-0">
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => {
                  const link = document.createElement('a');
                  link.href = docPreviewModal.url;
                  link.setAttribute('download', `${docPreviewModal.title}.pdf`);
                  link.setAttribute('target', '_blank');
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
              >
                Télécharger le fichier
              </Button>
              <Button 
                variant="primary" 
                size="sm"
                onClick={() => setDocPreviewModal({ isOpen: false, title: '', url: '' })}
              >
                Fermer
              </Button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
