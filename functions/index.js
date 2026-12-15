'use strict';
/* Family Play : envoie les notifications push (Firebase Cloud Messaging).
   Chaque foyer vit sous foyers/<code> dans Firestore. Quand une tâche, un joker, un événement ou une semaine
   est écrit, on calcule qui prévenir (notify.js) puis on envoie aux téléphones enregistrés sous
   foyers/<code>/devices (jeton + profil choisi sur l'appareil). */
const {onDocumentWritten} = require('firebase-functions/v2/firestore');
const {onSchedule} = require('firebase-functions/v2/scheduler');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {getMessaging} = require('firebase-admin/messaging');
const notify = require('./notify');
const foyer = require('./foyer');

initializeApp();
const REGION = 'europe-west1';
const SITE = 'https://adteixeira89.github.io/taches-foyer/';
const DEAD = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'];

// Envoie les messages d'un foyer. Renvoie {tried, sent, blocked} : téléphones visés, envois réussis, envois bloqués par la limite du jour.
// Garde-fous : au plus MAX_DEVICES téléphones par foyer (les plus récents) et DAILY_LIMIT envois par foyer et par jour (foyers/<code>/quota/<jour>).
async function deliver(code, messages){
  const db = getFirestore();
  const snap = await db.collection('foyers/' + code + '/devices').get();
  const all = snap.docs.map(d => ({ref: d.ref, token: d.get('token'), who: d.get('who'), mute: d.get('mute'), updatedAt: d.get('updatedAt')}));
  const devices = notify.limitDevices(all);
  const dead = new Set(), out = {tried: 0, sent: 0, blocked: 0};
  const quotaRef = db.doc('foyers/' + code + '/quota/' + notify.ymdInZone(Date.now(), notify.TIMEZONE));
  const q = await quotaRef.get();
  let used = q.exists ? Number((q.data() || {}).n) || 0 : 0;
  for (const m of messages) {
    let tokens = Array.from(new Set(notify.pickDevices(devices, m).map(d => d.token)));
    if (!tokens.length) continue;
    const allowed = notify.quotaAllow(used, tokens.length, notify.DAILY_LIMIT);
    out.blocked += tokens.length - allowed;
    tokens = tokens.slice(0, allowed);
    if (!tokens.length) continue;
    out.tried += tokens.length;
    const res = await getMessaging().sendEachForMulticast({
      tokens,
      notification: {title: m.title, body: m.body},
      data: {kind: m.kind || 'info'},
      webpush: {fcmOptions: {link: SITE + (m.link || '')}, notification: Object.assign({icon: SITE + 'icon-192.png', badge: SITE + 'icon-192.png', tag: m.tag}, m.vibrate ? {vibrate: m.vibrate} : {})}
    });
    res.responses.forEach((r, i) => { if (r.success) out.sent++; else if (r.error && DEAD.indexOf(r.error.code) >= 0) dead.add(tokens[i]); });
    used += tokens.length;
  }
  if (used) await quotaRef.set({n: used, at: Date.now()});
  // un jeton périmé (appli désinstallée, notifications retirées) est effacé
  await Promise.all(all.filter(d => dead.has(d.token)).map(d => d.ref.delete()));
  return out;
}

function watch(path, plan){
  return onDocumentWritten({document: path, region: REGION}, async event => {
    const code = event.params.code;
    if (!/^[A-Z0-9]{12}$/.test(code)) return;
    const after = event.data.after.exists ? event.data.after.data() : null;
    if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : null;
    const settings = await getFirestore().doc('foyers/' + code + '/settings/family').get();
    const messages = plan(before, after, notify.nameResolver(settings.exists ? settings.data() : null));
    if (messages.length) await deliver(code, messages).catch(e => console.error('Envoi échoué', code, e && e.message));
  });
}

// Un document foyers/<code>/reminderLog/<clé> est créé avant chaque envoi planifié : il ne part jamais deux fois.
const homeCode = d => { const home = d.ref.parent.parent; return home && home.parent && home.parent.id === 'foyers' && /^[A-Z0-9]{12}$/.test(home.id) ? home.id : null; };
// Réservation d'un envoi planifié : « sending » avant l'envoi, « sent » seulement après un envoi réel ; en cas d'échec elle est libérée (réessai à la prochaine exécution).
async function claim(db, code, key){
  const ref = db.doc('foyers/' + code + '/reminderLog/' + key), now = Date.now();
  try { await ref.create({at: now, state: 'sending'}); return true; }
  catch (e) {
    if (!(e && (e.code === 6 || /already exists/i.test(String(e.message || ''))))) throw e;
    const cur = await ref.get();
    if (cur.exists && notify.claimDecision(cur.data(), now) === 'claim') { await ref.set({at: now, state: 'sending'}); return true; }
    return false;
  }
}
// Envoie les messages réservés puis confirme (« sent ») ou libère les réservations si rien n'a pu partir.
async function deliverClaimed(db, byCode){
  for (const code of Object.keys(byCode)) {
    const {messages, keys} = byCode[code];
    let res = null;
    try { res = await deliver(code, messages); } catch (e) { console.error('Envoi échoué', code, e && e.message); }
    const failed = !res || (res.tried > 0 && res.sent === 0);
    await Promise.all(keys.map(k => { const ref = db.doc('foyers/' + code + '/reminderLog/' + k); return failed ? ref.delete() : ref.set({at: Date.now(), state: 'sent', sentAt: Date.now(), sent: res.sent}); }));
  }
}
const addTo = (byCode, code, key, messages) => { const e = byCode[code] = byCode[code] || {messages: [], keys: []}; e.messages.push(...messages); e.keys.push(key); };

// Rappels de tâches : chaque minute, on cherche les tâches dont l'heure de rappel vient de passer.
exports.sendReminders = onSchedule({schedule: 'every 1 minutes', region: REGION, timeoutSeconds: 120}, async () => {
  const db = getFirestore(), now = Date.now();
  const snap = await db.collectionGroup('tasks').where('remindAt', '>=', now - notify.REMIND_WINDOW_MS).where('remindAt', '<=', now).get();
  const byCode = {};
  for (const d of snap.docs) {
    const code = homeCode(d);
    if (!code) continue;
    const task = d.data(), messages = notify.planReminder(task, now), key = d.id + '_' + task.remindAt;
    if (!messages.length || !(await claim(db, code, key))) continue;
    addTo(byCode, code, key, messages);
  }
  await deliverClaimed(db, byCode);
});

// Événements du calendrier : chaque soir à 18 h, on prévient pour le lendemain (événements du jour et occurrences des séries).
// Une série n'a qu'un document (champs rec, skip, over) : on cherche les documents datés de demain ET les séries (recurring), puis on calcule
// l'occurrence de demain. Une même série ne compte qu'une fois (identifiant), et la réservation est par jour : jamais de doublon.
exports.sendEventReminders = onSchedule({schedule: '0 18 * * *', timeZone: notify.TIMEZONE, region: REGION, timeoutSeconds: 120}, async () => {
  const db = getFirestore(), tomorrow = notify.addDaysYmd(notify.ymdInZone(Date.now(), notify.TIMEZONE), 1);
  const [byDate, series] = await Promise.all([db.collectionGroup('events').where('date', '==', tomorrow).get(), db.collectionGroup('events').where('recurring', '==', true).get()]);
  const byCode = {}, seen = new Set(), names = {};
  for (const d of byDate.docs.concat(series.docs)) {
    const code = homeCode(d);
    if (!code || seen.has(code + '/' + d.id)) continue;
    seen.add(code + '/' + d.id);
    const occ = notify.occurrenceOf(d.data(), tomorrow);
    if (!occ) continue;
    if (!(code in names)) { const st = await db.doc('foyers/' + code + '/settings/family').get(); names[code] = notify.nameResolver(st.exists ? st.data() : null); }
    const messages = notify.planEventTomorrow(occ, names[code]), key = 'event_' + d.id + '_' + tomorrow;
    if (!messages.length || !(await claim(db, code, key))) continue;
    addTo(byCode, code, key, messages);
  }
  await deliverClaimed(db, byCode);
});

// Tâches en retard : chaque matin à 9 h, on demande si la tâche dont la date limite est passée est faite (une seule fois par date limite).
exports.sendOverdue = onSchedule({schedule: '0 9 * * *', timeZone: notify.TIMEZONE, region: REGION, timeoutSeconds: 120}, async () => {
  const db = getFirestore(), today = notify.ymdInZone(Date.now(), notify.TIMEZONE);
  const snap = await db.collectionGroup('tasks').where('due', '>=', notify.addDaysYmd(today, -notify.OVERDUE_DAYS)).where('due', '<', today).get();
  const byCode = {};
  for (const d of snap.docs) {
    const code = homeCode(d);
    if (!code) continue;
    const task = d.data(), messages = notify.planOverdue(task, today, d.id), key = 'overdue_' + d.id + '_' + task.due;
    if (!messages.length || !(await claim(db, code, key))) continue;
    addTo(byCode, code, key, messages);
  }
  await deliverClaimed(db, byCode);
});

// Purge : chaque nuit, on efface les journaux d'envoi, les compteurs du jour et les appareils jamais revus depuis longtemps.
// Durée de conservation réglable avec la variable d'environnement LOG_RETENTION_DAYS (30 jours par défaut, 365 au plus).
const purgeOld = async (db, group, field, cutoff) => {
  const snap = await db.collectionGroup(group).where(field, '<', cutoff).get();
  await Promise.all(snap.docs.map(d => d.ref.delete()));
  return snap.docs.length;
};
exports.purgeLogs = onSchedule({schedule: '30 3 * * *', timeZone: notify.TIMEZONE, region: REGION, timeoutSeconds: 300}, async () => {
  const db = getFirestore(), now = Date.now(), cutoff = notify.purgeCutoff(now, process.env.LOG_RETENTION_DAYS);
  const n = [await purgeOld(db, 'reminderLog', 'at', cutoff), await purgeOld(db, 'quota', 'at', cutoff),
    await purgeOld(db, 'devices', 'updatedAt', notify.purgeCutoff(now, 120))];
  console.log('Purge : ' + n[0] + ' journaux, ' + n[1] + ' compteurs, ' + n[2] + ' appareils inactifs');
});

exports.notifyTask = watch('foyers/{code}/tasks/{id}', notify.planTask);
exports.notifyJoker = watch('foyers/{code}/jokers/{id}', notify.planJoker);
exports.notifyEvent = watch('foyers/{code}/events/{id}', notify.planEvent);
exports.notifyWeek = watch('foyers/{code}/weeks/{id}', notify.planWeek);

// Suppression d'un foyer depuis l'application (réglages) : efface tout ce qui est rangé sous foyers/<code>, jetons de notification et journaux compris.
exports.deleteFoyer = onCall({region: REGION, timeoutSeconds: 300}, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connexion requise.');
  const data = request.data || {}, db = getFirestore();
  const code = String(data.code || '');
  let codes = null, hasFamily = false;
  if (foyer.CODE_RE.test(code)) {
    const [c, f] = await Promise.all([db.doc('foyers/' + code + '/settings/codes').get(), db.doc('foyers/' + code + '/settings/family').get()]);
    codes = c.exists ? c.data() : null; hasFamily = f.exists;
  }
  const refus = foyer.checkDeletion(data, codes, hasFamily);
  if (refus) throw new HttpsError(refus.code, refus.message);
  await db.recursiveDelete(db.doc('foyers/' + code));
  return {ok: true};
});
