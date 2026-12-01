import { askConfirm } from '../components/HavenDialogs';
import React, { useEffect, useState } from 'react';
import { ADMIN_ROLE_LABELS, adminRoleOf, type AdminRole } from '../services/adminRoles';

const ASSIGNABLE_ROLES: AdminRole[] = ['OPERATIONS', 'FINANCES', 'CONTENU', 'LECTURE'];
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, History, Loader2, Shield, UserRoundCog } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { apiService } from '../services/api';
import { AdminAuditEntry, User, UserRole } from '../types';
import { AdminAuditJournal } from '../components/AdminAuditJournal';
import { useListings } from '../contexts/ListingContext';
import type { AuditContext } from '../services/auditPresentation';
import { Button } from '../components/Button';

type GovernanceSection = 'TEAM' | 'AUDIT';

export const AdminGovernancePage: React.FC = () => {
  const { currentUser, isLoading } = useAuth();
  const navigate = useNavigate();
  const { listings } = useListings();
  const [auditContext, setAuditContext] = useState<Omit<AuditContext, 'listings'>>({ users: [], reports: [], incidents: [], contacts: [], bookings: [], legalDocs: [] });
  const [auditError, setAuditError] = useState<string | null>(null);
  const [section, setSection] = useState<GovernanceSection>('TEAM');
  const [team, setTeam] = useState<User[]>([]);
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [isLoadingPage, setIsLoadingPage] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [newAdmin, setNewAdmin] = useState({ firstName: '', lastName: '', email: '', adminRole: 'OPERATIONS' });

  const isPrimaryAdmin = currentUser?.role === UserRole.ADMIN && currentUser.adminLevel === 'PRIMARY';

  const loadGovernance = async () => {
    if (!isPrimaryAdmin) {
      setIsLoadingPage(false);
      return;
    }
    setIsLoadingPage(true);
    try {
      const [users, audit] = await Promise.all([apiService.users.getAll(), apiService.admin.listAudit()]);
      setTeam(users.filter(user => user.role === UserRole.ADMIN));
      setEntries(audit);
      setAuditError(null);
      setAuditContext(previous => ({ ...previous, users }));
      const needs = (type: string) => audit.some(entry => entry.targetType === type && !entry.targetLabel);
      const extra = await Promise.allSettled([
        needs('REPORT') ? apiService.reports.getAll() : Promise.resolve([]),
        needs('CONTACT_REQUEST') ? apiService.contactRequests.getAll() : Promise.resolve([]),
        needs('LEGAL_DOCUMENT') ? apiService.settings.getAllLegalDocuments() : Promise.resolve([])
      ]);
      setAuditContext(previous => ({ ...previous,
        reports: extra[0].status === 'fulfilled' ? extra[0].value : [],
        contacts: extra[1].status === 'fulfilled' ? extra[1].value : [],
        legalDocs: extra[2].status === 'fulfilled' ? extra[2].value : []
      }));
      if (extra.some(result => result.status === 'rejected')) setAuditError('Certaines fiches liées n’ont pas pu être chargées. Les entrées du journal restent consultables.');
    } catch (error) {
      console.error('Unable to load governance', error);
      toast.error('Impossible de charger la gouvernance administrative.');
      setAuditError('Impossible d’actualiser le journal. Les données déjà chargées sont conservées.');
    } finally {
      setIsLoadingPage(false);
    }
  };

  useEffect(() => {
    if (!isLoading && (!currentUser || currentUser.role !== UserRole.ADMIN)) navigate('/');
    if (!isLoading) void loadGovernance();
  }, [currentUser, isLoading]);

  const addAdministrator = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await apiService.admin.createAdministrator(newAdmin);
      setNewAdmin({ firstName: '', lastName: '', email: '', adminRole: 'OPERATIONS' });
      toast.success('Accès administrateur accordé.');
      await loadGovernance();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Impossible de créer l’accès administrateur.');
    } finally {
      setIsSaving(false);
    }
  };

  const changeRole = async (admin: User, adminRole: string) => {
    const label = ADMIN_ROLE_LABELS[adminRole as AdminRole]?.label || adminRole;
    if (!await askConfirm({ title: `Passer ${admin.firstName} ${admin.lastName} en rôle ${label} ?`, message: `${ADMIN_ROLE_LABELS[adminRole as AdminRole]?.description || ''} La personne sera déconnectée et devra se reconnecter. Le changement est inscrit au journal.`, confirmLabel: 'Changer le rôle' })) return;
    setIsSaving(true);
    try {
      await apiService.admin.changeAdministratorRole(admin.id, adminRole);
      toast.success(`Rôle de ${admin.firstName} ${admin.lastName} : ${label}.`);
      await loadGovernance();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Impossible de changer le rôle.');
    } finally {
      setIsSaving(false);
    }
  };

  const revokeAdministrator = async (admin: User) => {
    if (!await askConfirm({ title: 'Retirer l’accès administrateur ?', message: `${admin.firstName} ${admin.lastName} n’aura plus accès au back office. Ses sessions ouvertes sont fermées immédiatement.`, confirmLabel: 'Retirer', danger: true })) return;
    setIsSaving(true);
    try {
      await apiService.admin.revokeAdministrator(admin.id);
      toast.success(`Accès retiré pour ${admin.firstName} ${admin.lastName}.`);
      await loadGovernance();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Impossible de retirer cet accès.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || !currentUser || currentUser.role !== UserRole.ADMIN) return null;

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <div className="border-b-4 border-haven-red bg-haven-navy px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-6xl items-start justify-between gap-6">
          <div>
            <Link to="/admin/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-white/65 transition hover:text-white"><ArrowLeft size={16} />Retour à l’administration</Link>
            <div className="mt-6 flex items-center gap-3"><div className="rounded-xl bg-haven-red p-2 text-white"><Shield size={20} /></div><h1 className="font-heading text-3xl font-normal text-white">Gouvernance administrative</h1></div>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/70">Espace distinct de la gestion quotidienne : accès des administrateurs et historique des décisions prises dans le back-office.</p>
          </div>
          <div className="hidden rounded-2xl border border-white/15 bg-white/10 px-5 py-4 text-right sm:block"><p className="text-[11px] font-bold uppercase tracking-widest text-white/60">Compte connecté</p><p className="mt-1 text-sm font-bold text-white">{currentUser.email}</p></div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="-mt-6 flex w-fit rounded-2xl border border-gray-100 bg-white p-1 shadow-card">
          <button onClick={() => setSection('TEAM')} className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition ${section === 'TEAM' ? 'bg-haven-navy text-white' : 'text-gray-500 hover:bg-gray-50'}`}><UserRoundCog size={17} />Administrateurs</button>
          <button onClick={() => { setSection('AUDIT'); void loadGovernance(); }} className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition ${section === 'AUDIT' ? 'bg-haven-navy text-white' : 'text-gray-500 hover:bg-gray-50'}`}><History size={17} />Journal des actions</button>
        </div>

        {!isPrimaryAdmin ? (
          <div className="mt-8 rounded-3xl border border-amber-100 bg-amber-50 p-4 sm:p-8 shadow-card"><div className="flex items-start gap-4"><Shield className="mt-1 text-amber-600" /><div><h2 className="font-heading text-2xl font-normal text-haven-ink">Accès réservé à l’administrateur principal</h2><p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-600">Cette page est prête. Votre compte <strong>{currentUser.email}</strong> sera le seul à pouvoir gérer les administrateurs et consulter le journal dès l’activation de son statut principal.</p></div></div></div>
        ) : isLoadingPage && team.length === 0 && entries.length === 0 ? (
          <div className="flex min-h-64 items-center justify-center text-gray-400"><Loader2 className="mr-3 animate-spin" size={24} />Chargement…</div>
        ) : section === 'TEAM' ? (
          <div className="mt-8 space-y-7">
            <div className="rounded-3xl border border-gray-100 bg-white p-4 sm:p-8 shadow-card">
              <h2 className="font-heading text-2xl font-normal text-haven-ink">Accorder un accès administrateur</h2>
              <p className="mt-2 text-sm text-gray-500">La personne doit déjà avoir créé son compte HAVEN avec l’adresse indiquée.</p>
              <form onSubmit={addAdministrator} className="mt-7 grid gap-4 md:grid-cols-5">
                <input required value={newAdmin.firstName} onChange={event => setNewAdmin({ ...newAdmin, firstName: event.target.value })} placeholder="Prénom" className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-haven-red" />
                <input required value={newAdmin.lastName} onChange={event => setNewAdmin({ ...newAdmin, lastName: event.target.value })} placeholder="Nom" className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-haven-red" />
                <input required type="email" value={newAdmin.email} onChange={event => setNewAdmin({ ...newAdmin, email: event.target.value })} placeholder="Adresse e-mail HAVEN" className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-haven-red" />
                <select value={newAdmin.adminRole} onChange={event => setNewAdmin({ ...newAdmin, adminRole: event.target.value })} aria-label="Rôle" className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-haven-red">
                  {ASSIGNABLE_ROLES.map(role => <option key={role} value={role}>{ADMIN_ROLE_LABELS[role].label}</option>)}
                </select>
                <Button type="submit" disabled={isSaving} className="bg-haven-navy text-white">{isSaving ? <Loader2 className="animate-spin" size={17} /> : 'Accorder l’accès'}</Button>
                <p className="text-xs text-gray-500 md:col-span-5">{ADMIN_ROLE_LABELS[newAdmin.adminRole as AdminRole]?.description}</p>
              </form>
            </div>
            <div className="rounded-3xl border border-gray-100 bg-white p-4 sm:p-8 shadow-card">
              <h2 className="font-heading text-2xl font-normal text-haven-ink">Équipe d’administration</h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {team.map(admin => <div key={admin.id} className="flex items-center gap-4 rounded-2xl border border-gray-100 bg-gray-50 p-5"><img src={admin.avatarUrl} alt="" className="h-12 w-12 rounded-full border-2 border-white object-cover" /><div className="min-w-0 flex-1"><p className="truncate font-bold text-haven-ink">{admin.firstName} {admin.lastName}</p><p className="truncate text-xs text-gray-400">{admin.email}</p><p className={`mt-2 text-[11px] font-bold uppercase tracking-widest ${admin.adminLevel === 'PRIMARY' ? 'text-amber-600' : 'text-haven-red'}`}>{admin.adminLevel === 'PRIMARY' ? 'Administrateur principal' : `Rôle : ${ADMIN_ROLE_LABELS[adminRoleOf(admin) || 'OPERATIONS'].label}`}</p></div>{admin.adminLevel !== 'PRIMARY' && <select value={adminRoleOf(admin) || 'OPERATIONS'} disabled={isSaving} onChange={event => void changeRole(admin, event.target.value)} aria-label={`Rôle de ${admin.firstName} ${admin.lastName}`} className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs">{ASSIGNABLE_ROLES.map(role => <option key={role} value={role}>{ADMIN_ROLE_LABELS[role].label}</option>)}</select>}{admin.adminLevel !== 'PRIMARY' && <button onClick={() => void revokeAdministrator(admin)} disabled={isSaving} className="rounded-lg border border-red-100 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-haven-red hover:bg-red-50">Retirer</button>}</div>)}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-8">
            <AdminAuditJournal entries={entries} context={{ ...auditContext, listings }} loading={isLoadingPage} error={auditError}
              onRefresh={() => void loadGovernance()}
              onOpenTarget={entry => navigate(`/admin/dashboard?${entry.targetType === 'USER' ? 'user' : 'listing'}=${encodeURIComponent(entry.targetId)}`)} />
          </div>
        )}
      </div>
    </div>
  );
};
