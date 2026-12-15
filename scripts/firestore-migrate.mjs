// Move Haven to a paid (non free-tier) Firestore database, from the latest managed backup.
//   node --env-file=.env scripts/firestore-migrate.mjs status          databases, free tier flag, latest backup (read only)
//   node --env-file=.env scripts/firestore-migrate.mjs restore         restores the latest READY backup into a new database "haven"
//   node --env-file=.env scripts/firestore-migrate.mjs rules           publishes firestore.rules on "haven"
//   node --env-file=.env scripts/firestore-migrate.mjs switch          points the site at "haven" (firebase-applet-config.json)
//   node --env-file=.env scripts/firestore-migrate.mjs indexes         exports the indexes and TTL settings of the site's database
//                                                                      into firestore.indexes.json (read only on Firebase)
// Why: the database created by AI Studio is a free-tier database. It is capped at the free daily quota even
// though billing is enabled on the project: past the cap, every read fails until 9 a.m. and the site stops.
// A database restored from a backup is a normal billed database (only one free-tier database per project).
// The old database is never modified nor deleted by this script.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { applicationDefault } = require('firebase-admin/app');
const configUrl = new URL('../firebase-applet-config.json', import.meta.url);
const config = JSON.parse(readFileSync(configUrl, 'utf8'));
const project = `projects/${config.projectId}`;
const TARGET = process.env.TARGET_DATABASE || 'haven';
const { access_token: token } = await applicationDefault().getAccessToken();

async function call(url, method = 'GET', body) {
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': config.projectId }, body: body && JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(data.error || data).slice(0, 500)}`);
  return data;
}
const firestore = path => `https://firestore.googleapis.com/v1/${path}`;
const databases = async () => (await call(firestore(`${project}/databases`))).databases || [];
const latestBackup = async database => ((await call(firestore(`${project}/locations/-/backups`))).backups || [])
  .filter(item => item.database === `${project}/databases/${database}` && item.state === 'READY')
  .sort((a, b) => (b.snapshotTime || '').localeCompare(a.snapshotTime || ''))[0];

const command = process.argv[2] || 'status';
if (command === 'status') {
  for (const db of await databases()) console.log(`${db.name.split('/').pop()} · ${db.databaseEdition} · ${db.locationId} · ${db.freeTier ? 'GRATUITE (plafonnée)' : 'payante'}${db.name.endsWith(`/${config.firestoreDatabaseId}`) ? ' · utilisée par le site' : ''}`);
  const backup = await latestBackup(config.firestoreDatabaseId);
  console.log(backup ? `Dernière sauvegarde de la base du site : ${backup.snapshotTime}` : 'Aucune sauvegarde prête pour la base du site.');
} else if (command === 'restore') {
  if ((await databases()).some(db => db.name.endsWith(`/${TARGET}`))) throw new Error(`La base « ${TARGET} » existe déjà : rien n’est restauré une seconde fois.`);
  const backup = await latestBackup(config.firestoreDatabaseId);
  if (!backup) throw new Error('Aucune sauvegarde prête.');
  const operation = await call(firestore(`${project}/databases:restore`), 'POST', { databaseId: TARGET, backup: backup.name });
  console.log(`Restauration de la sauvegarde du ${backup.snapshotTime} lancée dans « ${TARGET} » (${operation.name}). Comptez quelques minutes ; « status » indique quand la base apparaît.`);
} else if (command === 'indexes') {
  // Read only: lets a new database (development copy, or recovery after an incident) be rebuilt identically.
  const base = `${project}/databases/${config.firestoreDatabaseId}/collectionGroups/-`;
  const indexes = ((await call(firestore(`${base}/indexes`))).indexes || [])
    .filter(index => index.state === 'READY' && index.queryScope !== 'COLLECTION_GROUP' || index.queryScope === 'COLLECTION_GROUP')
    .map(index => ({ collectionGroup: index.name.split('/collectionGroups/')[1].split('/')[0], queryScope: index.queryScope,
      fields: index.fields.filter(field => field.fieldPath !== '__name__').map(field => field.order ? { fieldPath: field.fieldPath, order: field.order } : field.arrayConfig ? { fieldPath: field.fieldPath, arrayConfig: field.arrayConfig } : { fieldPath: field.fieldPath }) }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const fields = ((await call(firestore(`${base}/fields?filter=indexConfig.usesAncestorConfig:false OR ttlConfig:*`))).fields || [])
    .filter(field => !field.name.endsWith('/fields/*'))
    .map(field => ({ collectionGroup: field.name.split('/collectionGroups/')[1].split('/')[0], fieldPath: field.name.split('/fields/')[1],
      ...(field.ttlConfig ? { ttl: true } : {}), indexes: (field.indexConfig?.indexes || []).map(index => ({ queryScope: index.queryScope, ...(index.order ? { order: index.order } : { arrayConfig: index.arrayConfig }) })) }));
  writeFileSync(new URL('../firestore.indexes.json', import.meta.url), JSON.stringify({ indexes, fieldOverrides: fields }, null, 2) + '\n');
  console.log(`firestore.indexes.json : ${indexes.length} index composite(s), ${fields.length} réglage(s) de champ, base « ${config.firestoreDatabaseId} ».`);
} else if (command === 'rules') {
  const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const rules = 'https://firebaserules.googleapis.com/v1';
  const ruleset = await call(`${rules}/${project}/rulesets`, 'POST', { source: { files: [{ name: 'firestore.rules', content: source }] } });
  const release = `${project}/releases/cloud.firestore/${TARGET}`;
  try { await call(`${rules}/${release}`, 'PATCH', { release: { name: release, rulesetName: ruleset.name } }); }
  catch { await call(`${rules}/${project}/releases`, 'POST', { name: release, rulesetName: ruleset.name }); }
  console.log(`Règles firestore.rules publiées sur « ${TARGET} » (${ruleset.name}).`);
} else if (command === 'switch') {
  const db = (await databases()).find(item => item.name.endsWith(`/${TARGET}`));
  if (!db) throw new Error(`La base « ${TARGET} » n’existe pas encore : lancez d’abord « restore ».`);
  if (db.freeTier) throw new Error(`La base « ${TARGET} » est gratuite (plafonnée) : bascule annulée.`);
  const previous = config.firestoreDatabaseId;
  writeFileSync(configUrl, `${JSON.stringify({ ...config, firestoreDatabaseId: TARGET }, null, 2)}\n`);
  console.log(`Le site utilise maintenant « ${TARGET} » (ancienne base conservée : ${previous}). Redémarrez le serveur.`);
} else {
  console.error('Commande inconnue. Utilisez status, restore, rules ou switch.');
  process.exit(1);
}
