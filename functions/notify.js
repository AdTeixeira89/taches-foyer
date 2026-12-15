'use strict';
/* Family Play : qui doit être prévenu, et de quoi. Logique pure (sans Firebase), testée dans notify.test.js.
   Chaque fonction reçoit l'état d'un document avant/après son écriture et renvoie une liste de messages :
   { to: ['m1', ...] | 'all', except: identifiant(s) évité(s) quand to = 'all', title, body, tag } */

const clip = (s, n) => { s = String(s == null ? '' : s).trim(); return s.length > (n || 80) ? s.slice(0, (n || 80) - 1) + '…' : s; };
const quote = s => '« ' + clip(s) + ' »';

// prénoms : a, b, c puis les membres ajoutés (settings/family.members)
function nameResolver(settings){
  const names = Object.assign({a: 'Papa', b: 'Maman', c: 'Enfant 1'}, (settings && settings.names) || {});
  ((settings && settings.members) || []).forEach(m => { if (m && m.id) names[m.id] = m.name || 'Membre'; });
  return k => names[k] || 'Quelqu’un';
}

// responsables d'une tâche : champ facultatif owners (plusieurs participants), sinon owner (un seul, anciennes données)
function ownersOf(t){
  const l = Array.isArray(t && t.owners) && t.owners.length ? t.owners : (t && t.owner ? [t.owner] : []);
  return Array.from(new Set(l.filter(x => typeof x === 'string' && x)));
}
const joinNames = (list, nameOf) => list.map(nameOf).join(list.length > 2 ? ', ' : ' et ').replace(/, ([^,]*)$/, ' et $1');

// une tâche : à sa création, tout le monde sauf l'auteur est prévenu ; chaque personne à qui elle est confiée
// reçoit un message qui lui est destiné (et pas deux). Plus tard, une tâche confiée à quelqu'un d'autre le prévient.
const FRESH_MS = 5 * 60 * 1000;  // on ne prévient que pour une création récente (pas pour une tâche recopiée ou restaurée)
function planTask(before, after, nameOf, now){
  if (before && before.status !== 'done' && after && after.status === 'done') return planDone(after, nameOf);
  if (!after || after.status === 'done') return [];
  const owners = ownersOf(after), tag = 'task-' + (after.title || '');
  const forYou = (author, others) => author + ' te confie ' + quote(after.title) + (others.length ? ' avec ' + joinNames(others, nameOf) : '');
  if (!before) {
    if (!after.by || !(Number(after.createdAt) > 0) || (now || Date.now()) - Number(after.createdAt) > FRESH_MS) return [];
    const out = [], title = quote(after.title), author = nameOf(after.by);
    const targets = owners.filter(o => o !== after.by);
    targets.forEach(o => out.push({cat: 'mine', to: [o], title: 'Une tâche pour toi', body: forYou(author, owners.filter(x => x !== o)), tag}));
    const skip = [after.by].concat(targets);
    if (!owners.length) out.push({cat: 'new', to: 'all', except: skip, title: 'Nouvelle tâche à prendre', body: author + ' a ajouté ' + title + '. Qui la prend ?', tag: 'task-new-' + (after.title || '')});
    else {
      const forWho = owners.length === 1 && owners[0] === after.by ? '' : ' pour ' + joinNames(owners, nameOf);
      out.push({cat: 'new', to: 'all', except: skip, title: 'Nouvelle tâche', body: author + ' a ajouté ' + title + forWho + '.', tag: 'task-new-' + (after.title || '')});
    }
    return out;
  }
  if (!owners.length || !after.by) return [];
  const before0 = ownersOf(before);
  return owners.filter(o => before0.indexOf(o) < 0 && o !== after.by)
    .map(o => ({cat: 'mine', to: [o], title: 'Une tâche pour toi', body: forYou(nameOf(after.by), owners.filter(x => x !== o)), tag}));
}

// une tâche vient d'être terminée : tous les autres sont prévenus (« ta-ding » dans l'app ouverte, vibration en plus sur Android).
// Celui qui a validé (doneBy) n'est pas prévenu ; les autres participants le sont (ils reçoivent aussi les points).
const ptsOf = t => Number(t && t.pts) > 0 ? Number(t.pts) : 2;
function planDone(task, nameOf){
  const who = ownersOf(task), names = who.length ? joinNames(who, nameOf) : (task.doneBy ? nameOf(task.doneBy) : 'Quelqu’un');
  const verb = who.length > 1 ? ' ont terminé ' : ' a terminé ', pts = ptsOf(task);
  return [{cat: 'done', to: 'all', except: task.doneBy || '', title: 'Tâche terminée !', kind: 'done', vibrate: [120, 60, 120, 60, 240],
    body: names + verb + quote(task.title) + ' · +' + pts + ' pt' + (pts > 1 ? 's' : '') + (who.length > 1 ? ' chacun' : '') + '. Bravo !', tag: 'task-done-' + (task.title || '')}];
}

// rappel d'une tâche à l'heure choisie (champ remindAt, en millisecondes) : aux responsables, ou à tous si la tâche est « à prendre »
const REMIND_WINDOW_MS = 60 * 60 * 1000;  // un rappel manqué de plus d'une heure n'est plus envoyé
function planReminder(task, now){
  const at = Number(task && task.remindAt), t = now || Date.now();
  if (!(at > 0) || task.status === 'done' || at > t || t - at > REMIND_WINDOW_MS) return [];
  const title = quote(task.title), owners = ownersOf(task);
  return [{cat: 'reminder', to: owners.length ? owners : 'all', except: '', title: 'Rappel', body: owners.length ? 'C’est l’heure : ' + title : 'Une tâche à prendre : ' + title, tag: 'remind-' + (task.title || '')}];
}

// date limite dépassée : le matin suivant, on demande aux responsables (ou à tous si « à prendre ») si la tâche est faite, et par qui, ou de repousser la date.
// Un message par tâche et par date limite (le lien ouvre directement la question dans l'app) ; au-delà de OVERDUE_DAYS jours, on n'insiste plus.
const OVERDUE_DAYS = 7;
function planOverdue(task, today, id){
  if (!task || task.status === 'done' || !/^\d{4}-\d{2}-\d{2}$/.test(task.due || '') || !/^\d{4}-\d{2}-\d{2}$/.test(today || '')) return [];
  if (task.due >= today || task.due < addDaysYmd(today, -OVERDUE_DAYS)) return [];
  const owners = ownersOf(task), when = dateLabel(task.due);
  return [{cat: 'reminder', to: owners.length ? owners : 'all', except: '', title: 'Tâche en retard : est-elle faite ?',
    body: quote(task.title) + ' était prévue ' + (when ? 'le ' + when : 'avant aujourd’hui') + '. Dis qui l’a faite, ou repousse la date.',
    tag: 'overdue-' + (id || task.title || ''), link: id ? '?retard=' + encodeURIComponent(id) : ''}];
}

// jokers : demande d'échange ou d'aide, puis réponse
function planJoker(before, after, nameOf){
  if (!after) return [];
  const t = quote(after.taskTitle);
  if (!before) {
    if (after.kind === 'swap' && after.status === 'pending' && after.to) {
      return [{cat: 'joker', to: [after.to], title: 'Demande d’échange', body: nameOf(after.who) + ' aimerait te passer ' + t + '. Ouvre l’app pour répondre.', tag: 'joker-swap'}];
    }
    if (after.kind === 'help' && after.status === 'open') {
      return after.want
        ? [{cat: 'joker', to: [after.want], title: 'Un coup de main ?', body: nameOf(after.who) + ' aimerait de l’aide pour ' + t + '.', tag: 'joker-help'}]
        : [{cat: 'joker', to: 'all', except: after.who, title: 'Un coup de main ?', body: nameOf(after.who) + ' aimerait de l’aide pour ' + t + '.', tag: 'joker-help'}];
    }
    return [];
  }
  if (before.status === after.status) return [];
  if (after.kind === 'swap' && before.status === 'pending') {
    if (after.status === 'accepted') return [{cat: 'joker', to: [after.who], title: 'Échange accepté', body: nameOf(after.to) + ' prend ' + t + '.', tag: 'joker-swap-answer'}];
    if (after.status === 'refused') return [{cat: 'joker', to: [after.who], title: 'Échange non retenu', body: nameOf(after.to) + ' ne peut pas prendre ' + t + ' cette fois.', tag: 'joker-swap-answer'}];
  }
  if (after.kind === 'help' && before.status === 'open' && after.status === 'accepted' && after.helper) {
    return [{cat: 'joker', to: [after.who], title: 'Merci à ' + nameOf(after.helper) + ' !', body: nameOf(after.helper) + ' s’en occupe : ' + t + '.', tag: 'joker-help-answer'}];
  }
  return [];
}

// événement du calendrier créé par quelqu'un d'autre
const FR_DATE = new Intl.DateTimeFormat('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'});
function dateLabel(d){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  return m ? FR_DATE.format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : '';
}
function planEvent(before, after, nameOf){
  if (before || !after || !after.title) return [];
  const when = [dateLabel(after.date), after.time ? 'à ' + after.time : ''].filter(Boolean).join(' ');
  const body = clip(after.title) + (when ? ' · ' + when : '');
  if (!after.who || after.who === 'all') return [{cat: 'event', to: 'all', except: after.by || '', title: 'Nouvel événement', body, tag: 'event'}];
  if (after.who === after.by) return [];
  return [{cat: 'event', to: [after.who], title: 'Nouvel événement pour toi', body, tag: 'event'}];
}

// la veille d'un événement du calendrier : la personne concernée, ou toute la famille (auteur compris)
const TIMEZONE = 'Europe/Paris';  // fuseau de la famille : « la veille à 18 h » se calcule dans ce fuseau
function ymdInZone(ms, tz){
  const p = {};
  new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
  return p.year + '-' + p.month + '-' + p.day;
}
function addDaysYmd(s, n){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}
function planEventTomorrow(event, nameOf){
  if (!event || !event.title || !/^\d{4}-\d{2}-\d{2}$/.test(event.date || '')) return [];
  const all = !event.who || event.who === 'all', nm = nameOf || (k => k);
  const lift = [event.takes ? nm(event.takes) + ' emmène' : '', event.brings ? nm(event.brings) + ' ramène' : ''].filter(Boolean).join(', ');
  const body = clip(event.title) + (event.time ? ' à ' + event.time : '') + (event.place ? ' · ' + clip(event.place, 40) : '') + (lift ? ' · ' + lift : '') + (all ? ' (toute la famille)' : '');
  return [{cat: 'event', to: all ? 'all' : [event.who], except: '', title: 'Demain dans le calendrier', body, tag: 'event-tomorrow'}];
}

/* RECUR:BEGIN (bloc identique dans index.html : testé par notify.test.js) */
// Événement qui se répète : `date` = première occurrence, `rec` = {freq: 'weekly' | 'biweekly' | 'monthly', until: 'AAAA-MM-JJ' (facultatif)},
// `skip` = dates supprimées, `over` = exceptions {<date d'origine>: {title, time, who, place, note, takes, brings, date (déplacée)}}.
const REC_FREQ = ['weekly', 'biweekly', 'monthly'];
const REC_FIELDS = ['title', 'time', 'who', 'place', 'note', 'takes', 'brings'];
const ymdParse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? [+m[1], +m[2], +m[3]] : null; };
const ymdDay = s => { const p = ymdParse(s); return p ? Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5) : NaN; };
const ymdPlus = (s, n) => { const d = new Date((ymdDay(s) + n) * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
const monthLen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function recOccursOn(ev, date){
  if (!ev || !ymdParse(ev.date) || !ymdParse(date)) return false;
  const rec = ev.rec;
  if (!rec || REC_FREQ.indexOf(rec.freq) < 0) return ev.date === date;
  if (date < ev.date || (ymdParse(rec.until) && date > rec.until)) return false;
  const diff = ymdDay(date) - ymdDay(ev.date);
  if (rec.freq === 'weekly') return diff % 7 === 0;
  if (rec.freq === 'biweekly') return diff % 14 === 0;
  const a = ymdParse(ev.date), b = ymdParse(date);   // chaque mois : même jour, ou le dernier jour du mois s'il est plus court
  return b[2] === Math.min(a[2], monthLen(b[0], b[1]));
}
// l'événement tel qu'il a lieu ce jour-là (exceptions appliquées), ou null : pas d'occurrence, supprimée, ou déplacée ailleurs
function occurrenceOf(ev, date){
  if (!ev) return null;
  const over = ev.over || {}, skip = Array.isArray(ev.skip) ? ev.skip : [];
  const make = (orig, o) => { const r = Object.assign({}, ev, {date: o && ymdParse(o.date) ? o.date : orig, occ: orig}); REC_FIELDS.forEach(k => { if (o && typeof o[k] === 'string') r[k] = o[k]; }); return r; };
  if (!ev.rec) return ev.date === date ? make(ev.date, null) : null;
  if (recOccursOn(ev, date) && skip.indexOf(date) < 0 && !(over[date] && ymdParse(over[date].date) && over[date].date !== date)) return make(date, over[date]);
  const moved = Object.keys(over).filter(k => over[k] && over[k].date === date && k !== date && skip.indexOf(k) < 0 && recOccursOn(ev, k))[0];
  return moved ? make(moved, over[moved]) : null;
}
/* RECUR:END */

// semaine terminée : le champion est connu
function planWeek(before, after, nameOf){
  if (before || !after || !Array.isArray(after.champions) || !after.champions.length) return [];
  const who = after.champions.map(nameOf).join(' et ');
  return [{cat: 'week', to: 'all', except: '', title: 'Champion de la semaine', body: who + ' (' + (Number(after.max) || 0) + ' pts). Bravo à toute la famille !', tag: 'week'}];
}

// quels appareils reçoivent un message ?
// types de notifications que chaque appareil peut couper (champ facultatif `mute` du document de l'appareil)
const NOTIF_CATS = ['mine', 'new', 'done', 'reminder', 'event', 'joker', 'week'];
function pickDevices(devices, msg){
  const except = [].concat(msg.except || []).filter(Boolean);
  const muted = d => Array.isArray(d.mute) && !!msg.cat && d.mute.indexOf(msg.cat) >= 0;
  return devices.filter(d => d && d.token && !muted(d) && (msg.to === 'all' ? except.indexOf(d.who) < 0 : msg.to.indexOf(d.who) >= 0));
}

// ---------- anti-spam et fiabilité des envois ----------
const MAX_DEVICES = 20;            // téléphones pris en compte par foyer (les plus récents) : un foyer ne peut pas être inondé d'appareils
const DAILY_LIMIT = 300;           // envois (un par téléphone) par foyer et par jour
const SENDING_STALE_MS = 10 * 60 * 1000;  // une réservation « en cours » plus vieille que cela est reprise (envoi interrompu)
const LOG_DAYS = 30, LOG_DAYS_MAX = 365;
function limitDevices(devices, max){
  const seen = new Set(), out = [];
  (devices || []).filter(d => d && d.token).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).forEach(d => {
    if (seen.has(d.token) || out.length >= (max || MAX_DEVICES)) return;
    seen.add(d.token); out.push(d);
  });
  return out;
}
// combien d'envois sont encore permis aujourd'hui (used = déjà envoyés, want = demandés)
function quotaAllow(used, want, limit){
  const u = Number(used) > 0 ? Number(used) : 0, l = limit || DAILY_LIMIT;
  return Math.max(0, Math.min(Number(want) || 0, l - u));
}
// un rappel : on le réserve avant l'envoi (état « sending »), il n'est « sent » qu'après l'envoi réel
function claimDecision(existing, now){
  if (!existing) return 'claim';
  if (existing.state === 'sending' && (now || Date.now()) - (Number(existing.at) || 0) > SENDING_STALE_MS) return 'claim';
  return 'skip';
}
// date avant laquelle les journaux sont purgés (durée en jours, 30 par défaut, 365 au plus)
function purgeCutoff(now, days){
  const d = Number(days) > 0 ? Math.min(Number(days), LOG_DAYS_MAX) : LOG_DAYS;
  return (now || Date.now()) - d * 864e5;
}

module.exports = {recOccursOn, occurrenceOf, REC_FREQ, limitDevices, quotaAllow, claimDecision, purgeCutoff, MAX_DEVICES, DAILY_LIMIT, SENDING_STALE_MS, LOG_DAYS, NOTIF_CATS, ownersOf, planDone, clip, nameResolver, planTask, planJoker, planEvent, planWeek, planReminder, planOverdue, planEventTomorrow, ymdInZone, addDaysYmd, pickDevices, dateLabel, REMIND_WINDOW_MS, OVERDUE_DAYS, TIMEZONE};
