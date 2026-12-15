'use strict';
/* Envoi des notifications : Firestore et Cloud Messaging sont remplacés par des doublures (rien n'est envoyé pour de vrai). */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const CODE = 'ABCD2345EFGH';
const state = {docs: new Map(), logDeleted: [], oldLogs: [], oldDevices: [], purged: [], devices: [], settings: null, sent: [], deleted: [], failToken: null, failCode: 'messaging/registration-token-not-registered', tasks: [], codes: null, recDeleted: [], events: [], logged: new Set()};

function stub(id, exports){ const f = require.resolve(id); require.cache[f] = {id: f, filename: f, loaded: true, exports}; }
stub('firebase-admin/app', {initializeApp(){}});
stub('firebase-admin/firestore', {getFirestore: () => ({
  collection: p => ({get: async () => ({docs: state.devices.map(d => ({ref: {delete: async () => { state.deleted.push(d.id); }}, get: k => d[k]}))})}),
  doc: p => ({
    path: p,
    get: async () => {
      if (/\/settings\/codes$/.test(p)) return {exists: !!state.codes, data: () => state.codes};
      if (/\/(reminderLog|quota)\//.test(p)) return {exists: state.docs.has(p), data: () => state.docs.get(p)};
      return {exists: !!state.settings, data: () => state.settings};
    },
    create: async d => { if (state.logged.has(p)) { const e = new Error('6 ALREADY_EXISTS: Document already exists'); e.code = 6; throw e; } state.logged.add(p); state.docs.set(p, d); },
    set: async d => { state.docs.set(p, d); if (/reminderLog/.test(p)) state.logged.add(p); },
    delete: async () => { state.docs.delete(p); state.logged.delete(p); state.logDeleted.push(p); }
  }),
  recursiveDelete: async ref => { state.recDeleted.push(ref.path); },
  collectionGroup: name => { const q = {where: (f, op, v) => { q.f.push([f, op, v]); return q; }, f: [], get: async () => ({docs: (name === 'events' ? state.events : name === 'reminderLog' ? state.oldLogs : name === 'devices' ? state.oldDevices : state.tasks).map(t => ({id: t.id, data: () => t.data, ref: {path: t.path || '', delete: async () => { state.purged.push(t.id); }, parent: {parent: {id: t.code || CODE, parent: {id: t.parent || 'foyers'}}}}}))})}; return q; }
})});
stub('firebase-admin/messaging', {getMessaging: () => ({sendEachForMulticast: async msg => {
  if (state.throwSend) { const e = new Error('Service FCM indisponible'); e.code = 'messaging/server-unavailable'; throw e; }
  if (state.failAll) return {responses: msg.tokens.map(() => ({success: false, error: {code: 'messaging/internal-error'}}))};
  state.sent.push(msg);
  return {responses: msg.tokens.map(t => t === state.failToken ? {success: false, error: {code: state.failCode}} : {success: true})};
}})});

const fns = require('./index.js');
const ev = (before, after, code) => ({params: {code: code || CODE, id: 'x'}, data: {
  before: {exists: !!before, data: () => before}, after: {exists: !!after, data: () => after}}});
const reset = () => { state.docs = new Map(); state.logDeleted = []; state.oldLogs = []; state.oldDevices = []; state.purged = []; state.tasks = []; state.events = []; state.logged = new Set(); state.devices = [
  {id: 'd1', token: 'tok-a', who: 'a'}, {id: 'd2', token: 'tok-b', who: 'b'}, {id: 'd3', token: 'tok-b2', who: 'b'}];
  state.settings = {names: {a: 'Papa', b: 'Maman', c: 'Fille'}}; state.sent = []; state.deleted = []; state.codes = null; state.recDeleted = []; state.failToken = null; };

test('nouvelle tâche confiée : le responsable reçoit son message, les autres « nouvelle tâche », l\'auteur rien', async () => {
  reset();
  state.devices.push({id: 'd4', token: 'tok-c', who: 'c'});
  await fns.notifyTask.run(ev(null, {title: 'Linge', owner: 'b', by: 'a', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.sent.length, 2);
  const pour = state.sent.find(m => m.notification.title === 'Une tâche pour toi'), autres = state.sent.find(m => m.notification.title === 'Nouvelle tâche');
  assert.deepEqual(pour.tokens, ['tok-b', 'tok-b2']);
  assert.match(pour.notification.body, /Papa te confie « Linge »/);
  assert.deepEqual(autres.tokens, ['tok-c']);
  assert.match(autres.notification.body, /Papa a ajouté « Linge » pour Maman/);
  assert.equal(pour.webpush.fcmOptions.link, 'https://adteixeira89.github.io/taches-foyer/');
});
test('nouvelle tâche « à prendre » : tous les téléphones sauf ceux de l\'auteur', async () => {
  reset();
  await fns.notifyTask.run(ev(null, {title: 'Poubelles', owner: '', by: 'a', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-b', 'tok-b2']);
  assert.equal(state.sent[0].notification.title, 'Nouvelle tâche à prendre');
});
test('tâche confiée plus tard : seuls les téléphones du nouveau responsable', async () => {
  reset();
  await fns.notifyTask.run(ev({title: 'Linge', owner: 'a'}, {title: 'Linge', owner: 'b', by: 'a', status: 'todo'}));
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-b', 'tok-b2']);
});
test('champion : tous les téléphones', async () => {
  reset();
  await fns.notifyWeek.run(ev(null, {champions: ['a'], max: 7}));
  assert.deepEqual(state.sent[0].tokens, ['tok-a', 'tok-b', 'tok-b2']);
});
test('événement pour toute la famille : l\'auteur n\'est pas prévenu', async () => {
  reset();
  await fns.notifyEvent.run(ev(null, {title: 'Cinéma', date: '2026-11-02', who: 'all', by: 'b'}));
  assert.deepEqual(state.sent[0].tokens, ['tok-a']);
});
test('aucun message si personne à prévenir ou document supprimé', async () => {
  reset();
  await fns.notifyTask.run(ev({title: 'x', owner: 'a'}, {title: 'x', owner: 'a', by: 'a', status: 'todo'}));
  await fns.notifyTask.run(ev({title: 'x', owner: 'b'}, null));
  await fns.notifyTask.run(ev({title: 'x', owner: 'a'}, {title: 'x', owner: 'c', by: 'a', status: 'todo'})); // aucun téléphone pour « c »
  assert.equal(state.sent.length, 0);
});
test('code de foyer invalide : ignoré', async () => {
  reset();
  await fns.notifyTask.run(ev(null, {title: 'x', owner: 'b', by: 'a', status: 'todo', createdAt: Date.now()}, 'pas-un-code'));
  assert.equal(state.sent.length, 0);
});
test('jeton périmé : le téléphone est retiré de la liste, les autres sont servis', async () => {
  reset(); state.failToken = 'tok-b';
  await fns.notifyTask.run(ev({title: 'Linge', owner: 'a'}, {title: 'Linge', owner: 'b', by: 'a', status: 'todo'}));
  assert.deepEqual(state.deleted, ['d2']);
  reset(); state.failToken = 'tok-b'; state.failCode = 'messaging/internal-error';
  await fns.notifyTask.run(ev({title: 'Linge', owner: 'a'}, {title: 'Linge', owner: 'b', by: 'a', status: 'todo'}));
  assert.deepEqual(state.deleted, [], 'une erreur passagère ne retire rien');
});

const T = () => Date.now();
test('rappels : envoyés une seule fois, même si la fonction repasse chaque minute', async () => {
  reset();
  state.tasks = [{id: 't1', code: CODE, data: {title: 'Médicament', owner: 'b', status: 'todo', remindAt: T() - 20000}}];
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-b', 'tok-b2']);
  assert.equal(state.sent[0].notification.title, 'Rappel');
  await fns.sendReminders.run({});
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1, 'pas de doublon aux passages suivants');
});
test('rappels : une nouvelle heure sur la même tâche est de nouveau envoyée', async () => {
  reset();
  const at1 = T() - 20000, at2 = T() - 10000;
  state.tasks = [{id: 't1', code: CODE, data: {title: 'X', owner: 'a', status: 'todo', remindAt: at1}}];
  await fns.sendReminders.run({});
  state.tasks = [{id: 't1', code: CODE, data: {title: 'X', owner: 'a', status: 'todo', remindAt: at2}}];
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 2);
});
test('rappels : tâche terminée, ancienne ou hors structure foyers ignorées ; « à prendre » à tous', async () => {
  reset();
  state.tasks = [
    {id: 'a', code: CODE, data: {title: 'Finie', owner: 'a', status: 'done', remindAt: T() - 1000}},
    {id: 'b', code: CODE, data: {title: 'Vieille', owner: 'a', status: 'todo', remindAt: T() - 3 * 3600000}},
    {id: 'c', code: CODE, parent: 'autre', data: {title: 'Ailleurs', owner: 'a', status: 'todo', remindAt: T() - 1000}},
    {id: 'd', code: 'pas-un-code', data: {title: 'Code faux', owner: 'a', status: 'todo', remindAt: T() - 1000}},
    {id: 'e', code: CODE, data: {title: 'Poubelles', owner: '', status: 'todo', remindAt: T() - 1000}}];
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-a', 'tok-b', 'tok-b2']);
  assert.match(state.sent[0].notification.body, /Poubelles/);
});

test('veille d\'événement : envoyée une seule fois, à la bonne personne ou à toute la famille', async () => {
  reset();
  const tomorrow = notifyLib().addDaysYmd(notifyLib().ymdInZone(Date.now(), 'Europe/Paris'), 1);
  state.events = [
    {id: 'e1', code: CODE, data: {title: 'Dentiste', date: tomorrow, time: '14:30', who: 'b'}},
    {id: 'e2', code: CODE, data: {title: 'Anniversaire', date: tomorrow, who: 'all', by: 'a'}},
    {id: 'e3', code: CODE, parent: 'autre', data: {title: 'Ailleurs', date: tomorrow, who: 'all'}}];
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 2);
  const dent = state.sent.find(m => /Dentiste/.test(m.notification.body)), anniv = state.sent.find(m => /Anniversaire/.test(m.notification.body));
  assert.deepEqual(dent.tokens, ['tok-b', 'tok-b2']);
  assert.equal(dent.notification.title, 'Demain dans le calendrier');
  assert.deepEqual(anniv.tokens, ['tok-a', 'tok-b', 'tok-b2'], 'toute la famille, auteur compris');
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 2, 'pas de doublon si la fonction repasse');
});
test('tâches en retard : une seule fois par date limite, au responsable, avec le lien de la tâche', async () => {
  reset();
  const today = notifyLib().ymdInZone(Date.now(), 'Europe/Paris'), yest = notifyLib().addDaysYmd(today, -1);
  state.tasks = [
    {id: 't1', code: CODE, data: {title: 'Linge', owner: 'b', status: 'todo', due: yest}},
    {id: 't2', code: CODE, data: {title: 'Finie', owner: 'a', status: 'done', due: yest}},
    {id: 't3', code: CODE, data: {title: 'Aujourd\'hui', owner: 'a', status: 'todo', due: today}},
    {id: 't4', code: CODE, parent: 'autre', data: {title: 'Ailleurs', owner: 'a', status: 'todo', due: yest}}];
  await fns.sendOverdue.run({});
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-b', 'tok-b2']);
  assert.equal(state.sent[0].webpush.fcmOptions.link, 'https://adteixeira89.github.io/taches-foyer/?retard=t1');
  await fns.sendOverdue.run({});
  assert.equal(state.sent.length, 1, 'pas de doublon le lendemain matin');
  state.tasks[0].data.due = notifyLib().addDaysYmd(today, -2);
  await fns.sendOverdue.run({});
  assert.equal(state.sent.length, 2, 'une nouvelle date limite dépassée est de nouveau signalée');
});
test('tâche terminée : envoyée aux autres téléphones avec le type « done » et la vibration', async () => {
  reset();
  state.devices.push({id: 'd4', token: 'tok-c', who: 'c'});
  await fns.notifyTask.run(ev({title: 'Linge', owner: 'b', status: 'doing'}, {title: 'Linge', owner: 'b', status: 'done', doneBy: 'b', pts: 2}));
  assert.equal(state.sent.length, 1);
  assert.deepEqual(state.sent[0].tokens, ['tok-a', 'tok-c'], 'pas les téléphones de celui qui a validé');
  assert.deepEqual(state.sent[0].data, {kind: 'done'});
  assert.deepEqual(state.sent[0].webpush.notification.vibrate, [120, 60, 120, 60, 240]);
  assert.equal(state.sent[0].notification.title, 'Tâche terminée !');
});
test('autres messages : type « info », sans vibration imposée', async () => {
  reset();
  await fns.notifyWeek.run(ev(null, {champions: ['a'], max: 7}));
  assert.deepEqual(state.sent[0].data, {kind: 'info'});
  assert.equal('vibrate' in state.sent[0].webpush.notification, false);
});
test('suppression du foyer : connexion, confirmation et code de l\'organisateur exigés, puis tout est effacé', async () => {
  reset();
  const call = (data, auth) => fns.deleteFoyer.run({data, auth: auth === undefined ? {uid: 'u1'} : auth});
  await assert.rejects(call({code: CODE, confirm: 'SUPPRIMER'}, null), /Connexion requise/);
  await assert.rejects(call({code: CODE}), /Confirmation manquante/);
  await assert.rejects(call({code: 'zz', confirm: 'SUPPRIMER'}), /invalide/);
  assert.deepEqual(state.recDeleted, []);
  await call({code: CODE, confirm: 'SUPPRIMER'});   // ancien foyer sans codes
  assert.deepEqual(state.recDeleted, ['foyers/' + CODE]);
  state.recDeleted = []; state.codes = {admin: 'a', codes: {a: 'K7P2QX', b: 'MM3344'}};
  await assert.rejects(call({code: CODE, confirm: 'SUPPRIMER', adminCode: 'MM3344'}), /organisateur/);
  await assert.rejects(call({code: CODE, confirm: 'SUPPRIMER'}), /organisateur/);
  assert.deepEqual(state.recDeleted, []);
  await call({code: CODE, confirm: 'SUPPRIMER', adminCode: 'K7P2QX'});
  assert.deepEqual(state.recDeleted, ['foyers/' + CODE]);
  state.recDeleted = []; state.codes = null; state.settings = null;
  await assert.rejects(call({code: CODE, confirm: 'SUPPRIMER'}), /Aucun foyer/);
  assert.deepEqual(state.recDeleted, [], 'un foyer inconnu n\'efface rien');
});
test('appareil qui coupe « Tâches terminées » : pas de message de ce type, les autres arrivent', async () => {
  reset();
  state.devices = [{id: 'd1', token: 'tok-a', who: 'a', mute: ['done']}, {id: 'd2', token: 'tok-b', who: 'b'}, {id: 'd3', token: 'tok-c', who: 'c', mute: ['mine']}];
  await fns.notifyTask.run(ev({title: 'Linge', owner: 'b', status: 'doing'}, {title: 'Linge', owner: 'b', status: 'done', doneBy: 'b', pts: 2}));
  assert.deepEqual(state.sent.map(m => m.tokens), [['tok-c']], 'a coupé « terminées », b a validé : seul c est prévenu');
  state.sent = [];
  await fns.notifyTask.run(ev(null, {title: 'Vitres', owner: 'c', by: 'b', status: 'todo', createdAt: Date.now()}));
  assert.deepEqual(state.sent.map(m => m.tokens).sort(), [['tok-a']], 'c a coupé « tâche pour moi » : il ne reçoit rien ; a reçoit « nouvelle tâche »');
});
function notifyLib(){ return require('./notify'); }


/* ---------- anti-spam, rappels fiables, purge (invite : validation des données et anti-spam) ---------- */
const day = () => require('./notify').ymdInZone(Date.now(), 'Europe/Paris');
const remindTask = () => [{id: 'r1', code: CODE, data: {title: 'Linge', owner: 'a', status: 'todo', remindAt: Date.now() - 1000}}];

test('rappel : si l\'envoi échoue, il n\'est PAS marqué envoyé et repart à la minute suivante', async () => {
  reset(); state.tasks = remindTask(); state.throwSend = true;
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 0);
  assert.equal(state.logged.size, 0, 'journal libéré après l\'échec');
  state.throwSend = false;
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1, 'renvoyé après la panne');
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1, 'puis une seule fois');
  const log = [...state.docs.entries()].find(([k]) => /reminderLog/.test(k));
  assert.equal(log[1].state, 'sent');
  assert.ok(log[1].sentAt > 0);
});
test('rappel : tous les jetons refusés (panne passagère) = pas marqué envoyé', async () => {
  reset(); state.tasks = remindTask(); state.failAll = true;
  await fns.sendReminders.run({});
  assert.equal(state.logged.size, 0);
  state.failAll = false;
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1);
});
test('rappel : une réservation « en cours » récente bloque le doublon, une réservation périmée est reprise', async () => {
  reset(); state.tasks = remindTask();
  const key = 'foyers/' + CODE + '/reminderLog/r1_';
  const task = state.tasks[0].data; const p = key + task.remindAt;
  state.logged.add(p); state.docs.set(p, {at: Date.now() - 1000, state: 'sending'});
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 0, 'envoi déjà en cours ailleurs');
  state.docs.set(p, {at: Date.now() - 20 * 60 * 1000, state: 'sending'});
  await fns.sendReminders.run({});
  assert.equal(state.sent.length, 1, 'envoi interrompu repris');
});
test('limite quotidienne par foyer : au-delà, plus rien ne part, usage normal inchangé en dessous', async () => {
  reset();
  state.docs.set('foyers/' + CODE + '/quota/' + day(), {n: 299, at: Date.now()});
  await fns.notifyTask.run(ev(null, {title: 'Linge', owner: 'a', by: 'b', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.sent.length, 1, 'un message encore permis (299 sur 300)');
  assert.equal(state.sent[0].tokens.length, 1);
  await fns.notifyTask.run(ev(null, {title: 'Autre', owner: 'a', by: 'b', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.sent.length, 1, 'limite atteinte : bloqué');
  assert.equal(state.docs.get('foyers/' + CODE + '/quota/' + day()).n, 300);
});
test('peu de messages : le compteur du jour augmente du nombre de téléphones prévenus', async () => {
  reset();
  await fns.notifyTask.run(ev(null, {title: 'Poubelles', owner: '', by: 'a', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.docs.get('foyers/' + CODE + '/quota/' + day()).n, 2 /* b et b2 */ );
});
test('appareils inondés : au plus 20 téléphones par foyer, les plus récents', async () => {
  reset(); state.devices = [];
  for (let i = 0; i < 60; i++) state.devices.push({id: 'x' + i, token: 'tok' + i, who: 'b', updatedAt: i});
  await fns.notifyTask.run(ev(null, {title: 'Poubelles', owner: '', by: 'a', status: 'todo', createdAt: Date.now()}));
  assert.equal(state.sent[0].tokens.length, 20);
  assert.ok(state.sent[0].tokens.includes('tok59') && !state.sent[0].tokens.includes('tok0'));
});
test('purge : journaux et appareils anciens effacés, durée configurable, récents gardés', async () => {
  reset();
  state.oldLogs = [{id: 'l1', code: CODE}, {id: 'l2', code: CODE}];
  state.oldDevices = [{id: 'dv1', code: CODE}];
  await fns.purgeLogs.run({});
  assert.deepEqual(state.purged.sort(), ['dv1', 'l1', 'l2']);
});

/* ---------- calendrier : séries d'événements (veille à 18 h, sans doublon) ---------- */
test('séries : la veille d\'une occurrence, un seul rappel (école chaque semaine, lieu et qui emmène)', async () => {
  reset();
  const lib = notifyLib(), tomorrow = lib.addDaysYmd(lib.ymdInZone(Date.now(), 'Europe/Paris'), 1);
  const start = lib.addDaysYmd(tomorrow, -21);   // la série a commencé il y a 3 semaines : demain est une occurrence
  state.settings = {names: {a: 'Papa', b: 'Maman', c: 'Léa'}}; state.devices.push({id: 'd9', token: 'tok-c', who: 'c'});
  state.events = [{id: 's1', code: CODE, data: {title: 'Foot', date: start, time: '14:00', who: 'c', place: 'Stade', takes: 'a', brings: 'b', rec: {freq: 'weekly'}, recurring: true}}];
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 1, 'un seul message malgré les deux requêtes (date et séries)');
  assert.match(state.sent[0].notification.body, /Foot à 14:00 · Stade · Papa emmène, Maman ramène/);
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 1, 'pas de doublon au second passage');
});
test('séries : jour sans occurrence, occurrence supprimée, série terminée : aucun rappel', async () => {
  reset();
  const lib = notifyLib(), tomorrow = lib.addDaysYmd(lib.ymdInZone(Date.now(), 'Europe/Paris'), 1);
  state.events = [
    {id: 'n1', code: CODE, data: {title: 'Mardi seulement', date: lib.addDaysYmd(tomorrow, -3), who: 'all', rec: {freq: 'weekly'}, recurring: true}},
    {id: 'n2', code: CODE, data: {title: 'Supprimée', date: lib.addDaysYmd(tomorrow, -7), who: 'all', rec: {freq: 'weekly'}, recurring: true, skip: [tomorrow]}},
    {id: 'n3', code: CODE, data: {title: 'Terminée', date: lib.addDaysYmd(tomorrow, -14), who: 'all', rec: {freq: 'weekly', until: lib.addDaysYmd(tomorrow, -7)}, recurring: true}}];
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 0);
});
test('séries : occurrence modifiée ou déplacée vers demain', async () => {
  reset();
  const lib = notifyLib(), tomorrow = lib.addDaysYmd(lib.ymdInZone(Date.now(), 'Europe/Paris'), 1), dayAfter = lib.addDaysYmd(tomorrow, 1);
  state.events = [
    {id: 'o1', code: CODE, data: {title: 'Piscine', date: lib.addDaysYmd(tomorrow, -7), time: '17:00', who: 'all', rec: {freq: 'weekly'}, recurring: true, over: {[tomorrow]: {time: '18:30', place: 'Bassin 2'}}}},
    {id: 'o2', code: CODE, data: {title: 'Danse', date: lib.addDaysYmd(dayAfter, -7), who: 'b', rec: {freq: 'weekly'}, recurring: true, over: {[dayAfter]: {date: tomorrow}}}}];
  await fns.sendEventReminders.run({});
  assert.equal(state.sent.length, 2);
  assert.match(state.sent.find(m => /Piscine/.test(m.notification.body)).notification.body, /Piscine à 18:30 · Bassin 2/);
  assert.ok(state.sent.find(m => /Danse/.test(m.notification.body)), 'occurrence déplacée à demain');
});
