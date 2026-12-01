/**
 * Administrator roles (decided by Paul on 2 December 2026) and what each may read or do.
 * The server checks these permissions on every admin route; Firestore rules mirror them for direct reads and
 * writes (firestore.rules, adminCan()). The interface only hides what a role cannot use.
 */
export const ADMIN_ROLES = ['PRINCIPAL', 'OPERATIONS', 'FINANCES', 'CONTENU', 'LECTURE'] as const;
export type AdminRole = typeof ADMIN_ROLES[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, { label: string; description: string }> = {
  PRINCIPAL: { label: 'Principal', description: 'Tout, y compris l’équipe, les exceptions et le journal des actions.' },
  OPERATIONS: { label: 'Opérations', description: 'Réservations, support, logements, membres et pièces d’identité ; finances en lecture.' },
  FINANCES: { label: 'Finances', description: 'Paiements, remboursements, versements, échéances et cautions ; le reste en lecture.' },
  CONTENU: { label: 'Contenu', description: 'Articles, avis, aide et documents légaux ; audience.' },
  LECTURE: { label: 'Lecture seule', description: 'Consulte tout sauf les pièces d’identité, sans pouvoir agir.' },
};

export type AdminPermission =
  | 'admin.read' | 'stats.read'
  | 'bookings.read' | 'bookings.write'
  | 'listings.read' | 'listings.write'
  | 'members.read' | 'members.write' | 'members.rgpd' | 'identity.view'
  | 'support.read' | 'support.write'
  | 'finances.read' | 'finances.write'
  | 'monitoring.read' | 'monitoring.write'
  | 'content.read' | 'content.write'
  | 'governance';

const READ_ALL: AdminPermission[] = ['admin.read', 'stats.read', 'bookings.read', 'listings.read', 'members.read', 'support.read', 'finances.read', 'monitoring.read', 'content.read'];

const GRANTS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  PRINCIPAL: new Set<AdminPermission>([...READ_ALL, 'bookings.write', 'listings.write', 'members.write', 'members.rgpd', 'identity.view', 'support.write', 'finances.write', 'monitoring.write', 'content.write', 'governance']),
  OPERATIONS: new Set<AdminPermission>([...READ_ALL, 'bookings.write', 'listings.write', 'members.write', 'members.rgpd', 'identity.view', 'support.write', 'monitoring.write']),
  FINANCES: new Set<AdminPermission>([...READ_ALL, 'finances.write']),
  CONTENU: new Set<AdminPermission>(['admin.read', 'stats.read', 'listings.read', 'content.read', 'content.write']),
  LECTURE: new Set<AdminPermission>(READ_ALL),
};

type AdminProfile = { role?: unknown; adminLevel?: unknown; adminRole?: unknown } | undefined | null;

/** Role of an administrator. Older accounts carry only adminLevel: PRIMARY → Principal, others → Opérations (what they could do until now). */
export function adminRoleOf(profile: AdminProfile): AdminRole | null {
  if (!profile || profile.role !== 'ADMIN') return null;
  if (typeof profile.adminRole === 'string' && (ADMIN_ROLES as readonly string[]).includes(profile.adminRole)) return profile.adminRole as AdminRole;
  return profile.adminLevel === 'PRIMARY' ? 'PRINCIPAL' : 'OPERATIONS';
}

export const roleCan = (role: AdminRole | null, permission: AdminPermission) => Boolean(role && GRANTS[role].has(permission));

/** Firestore rules need the same lists: roles allowed for a permission. */
export const rolesWith = (permission: AdminPermission) => ADMIN_ROLES.filter(role => GRANTS[role].has(permission));

export const isAdminRole = (value: unknown): value is AdminRole => typeof value === 'string' && (ADMIN_ROLES as readonly string[]).includes(value);
