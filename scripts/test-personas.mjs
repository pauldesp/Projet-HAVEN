// Test personas for realistic end-to-end tests: Claude plays owners and tenants on localhost, Paul plays the admin.
// The accounts, passwords and roles are kept in scripts/test-personas.local.json (ignored by Git, never published).
//   node --env-file=.env scripts/test-personas.mjs list                  test accounts known to Firebase Auth
//   node --env-file=.env scripts/test-personas.mjs confirm-email <email> marks the address confirmed in Firebase Auth
// Why confirm-email: while Resend has no validated domain, confirmation links never reach @example.com addresses.
// The persona then clicks « J'ai confirmé » in the site, which runs the normal server check. Only test addresses
// (@example.com) are accepted, so a real member can never be touched by this script.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const auth = getAuth(initializeApp({ credential: applicationDefault(), projectId: config.projectId }));
const isTestAddress = email => /^[a-z0-9.+-]+@example\.com$/i.test(String(email || ''));

const [command = 'list', email] = process.argv.slice(2);
if (command === 'list') {
  const personas = JSON.parse(readFileSync(new URL('./test-personas.local.json', import.meta.url), 'utf8')).personas;
  for (const persona of personas) {
    const account = await auth.getUserByEmail(persona.email).catch(() => null);
    console.log(`${persona.name.padEnd(28)} ${persona.role.padEnd(9)} ${account ? `compte créé, e-mail ${account.emailVerified ? 'confirmé' : 'non confirmé'}` : 'pas encore inscrit'}`);
  }
} else if (command === 'confirm-email') {
  if (!isTestAddress(email)) { console.error('Refusé : seules les adresses de test @example.com sont acceptées.'); process.exit(1); }
  const account = await auth.getUserByEmail(email);
  await auth.updateUser(account.uid, { emailVerified: true });
  console.log(`Adresse confirmée dans Firebase Auth : ${email}`);
} else {
  console.error('Commandes : list, confirm-email <email>');
  process.exit(1);
}
