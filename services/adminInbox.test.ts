import { test as it } from 'node:test';
import assert from 'node:assert/strict';
import { buildNotifications, buildTasks, type InboxSources } from './adminInbox';

const NOW = Date.parse('2026-12-04T10:00:00Z');
const empty: InboxSources = { listingsToReview: [], membersToReview: [], reports: [], contacts: [], incidents: [], claims: [], failedInstallments: [], transfersToReview: [], taxRequests: [], mailsToCheck: 0, openErrors: 0 };

it('puts urgent work first and turns late normal tasks into high priority', () => {
  const tasks = buildTasks({ ...empty,
    listingsToReview: [{ id: 'L1', title: 'Rue A', updatedAt: '2026-11-20T10:00:00Z' }],
    contacts: [{ id: 'C1', name: 'Léa', createdAt: '2026-12-04T09:00:00Z' }],
    reports: [{ id: 'R1', status: 'NEW', createdAt: '2026-12-04T08:00:00Z' }],
  }, 'PRINCIPAL', NOW);
  assert.deepEqual(tasks.map(task => [task.id, task.priority]), [['REPORT_R1', 'URGENT'], ['LISTING_L1', 'HIGH'], ['CONTACT_C1', 'NORMAL']]);
});

it('shows each role only the work it can do', () => {
  const sources = { ...empty, reports: [{ id: 'R1', status: 'NEW', createdAt: '2026-12-04T08:00:00Z' }], failedInstallments: [{ bookingId: 'B1', title: 'Rue A', attempts: 2 }] };
  assert.deepEqual(buildTasks(sources, 'FINANCES', NOW).map(task => task.id), ['INSTALLMENT_B1']);
  assert.deepEqual(buildTasks(sources, 'OPERATIONS', NOW).map(task => task.id), ['REPORT_R1']);
  assert.deepEqual(buildTasks(sources, 'LECTURE', NOW), []);
  assert.deepEqual(buildTasks(sources, 'CONTENU', NOW), []);
});

it('flags tax requests past their deadline', () => {
  const [task] = buildTasks({ ...empty, taxRequests: [{ ownerId: 'O1', name: 'Marc', deadlineAt: '2026-12-01T00:00:00Z' }] }, 'PRINCIPAL', NOW);
  assert.equal(task.priority, 'HIGH');
  assert.match(task.title, /suspendus/);
});

it('lists recent events newest first, once each, with their acknowledgement', () => {
  const sources = { ...empty,
    contacts: [{ id: 'C1', name: 'Léa', createdAt: '2026-12-03T09:00:00Z' }, { id: 'OLD', name: 'Ancien', createdAt: '2026-10-01T09:00:00Z' }],
    reports: [{ id: 'R1', status: 'NEW', createdAt: '2026-12-04T08:00:00Z' }, { id: 'R2', status: 'RESOLVED', createdAt: '2026-12-04T07:00:00Z' }],
  };
  const acks = new Map([['CONTACT_C1', { by: 'Paul', at: '2026-12-03T10:00:00Z' }]]);
  const items = buildNotifications(sources, 'PRINCIPAL', acks, NOW);
  assert.deepEqual(items.map(item => item.id), ['REPORT_R1', 'CONTACT_C1']);
  assert.equal(items[1].acknowledged?.by, 'Paul');
});

it('demande de paiement d’un apporteur : tâche et notification pour les Finances', () => {
  const sources = { listingsToReview: [], membersToReview: [], reports: [], contacts: [], incidents: [], claims: [], failedInstallments: [], transfersToReview: [], taxRequests: [], mailsToCheck: 0, openErrors: 0,
    payoutRequests: [{ introducerId: 'u1', name: 'David Noir', amountCents: 6250, requestedAt: new Date().toISOString() }] };
  const tasks = buildTasks(sources, 'FINANCES');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].section, 'SPONSORSHIP');
  assert.match(tasks[0].title, /62,50/);
  assert.equal(buildTasks(sources, 'CONTENU').length, 0);
  assert.match(buildNotifications(sources, 'PRINCIPAL', new Map())[0].title, /David Noir demande le paiement/);
});
