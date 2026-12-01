import { useEffect, useState } from 'react';

/**
 * Which environment the back office is looking at, shown permanently so test data and payments are never
 * mistaken for real ones (lot 1, separation test / production).
 */
export function environmentLabel(health: { env?: string; paymentMode?: string; stripeTest?: boolean }) {
  const production = health.env === 'production';
  const realPayments = health.paymentMode === 'STRIPE' && health.stripeTest === false;
  if (production && realPayments) return { live: true, label: 'Production · paiements réels' };
  if (production) return { live: false, label: 'Production · paiements de test' };
  return { live: false, label: health.paymentMode === 'STRIPE' ? 'Environnement de test · Stripe en mode test' : 'Environnement de test · paiements simulés' };
}

export function useEnvironment() {
  const [environment, setEnvironment] = useState<{ live: boolean; label: string } | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/health').then(response => response.json()).then(health => { if (active) setEnvironment(environmentLabel(health)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return environment;
}
