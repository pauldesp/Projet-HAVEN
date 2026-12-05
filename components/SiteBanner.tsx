import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Lot 8: the information banner and the maintenance notice set in the back office. Never on the home page, whose
 * text and layout are locked; everywhere else, at the top of the page.
 */
type Status = { switches: { maintenance: boolean; maintenanceMessage: string; bookingsOpen: boolean; paymentsOpen: boolean } | null; banner: { text: string; tone: 'INFO' | 'WARNING' } | null };

export function SiteBanner() {
  const location = useLocation();
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => { void fetch('/api/site-status').then(response => response.ok ? response.json() : null).then(setStatus).catch(() => undefined); }, [location.pathname]);
  if (location.pathname === '/' || location.pathname.startsWith('/admin') || !status) return null;
  const maintenance = status.switches?.maintenance;
  const paused = status.switches && (!status.switches.bookingsOpen || !status.switches.paymentsOpen);
  const text = maintenance ? (status.switches!.maintenanceMessage || 'Haven est en maintenance pour quelques instants : les réservations et paiements reprendront très vite.')
    : paused ? 'Les réservations sont momentanément suspendues. Elles reprennent très vite.'
    : status.banner?.text;
  if (!text) return null;
  const warning = maintenance || paused || status.banner?.tone === 'WARNING';
  return <div role="status" className={`px-4 py-2 text-center text-sm font-semibold ${warning ? 'bg-amber-100 text-amber-900' : 'bg-haven-navy text-white'}`}>{text}</div>;
}
