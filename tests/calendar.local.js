// Tests calendrier : séries, exception d'une occurrence, suppression (une, suivantes, série), lieu, qui emmène / ramène
// Lancer : PW=$(npm root -g)/playwright node tests/calendar.local.js
const { chromium } = require(process.env.PW || 'playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/const FIREBASE_CONFIG = \{[\s\S]*?\n\};/, 'const FIREBASE_CONFIG = null;');
const TMP = path.join(os.tmpdir(), 'family-play-local-test-cal.html'); fs.writeFileSync(TMP, SRC);
const URL = 'file://' + TMP;
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + m); };
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), k);
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const prefs = view => ({meSet: true, me: 'a', view, calMode: 'list', fx: {anim: false, sound: false, chosen: true}});
async function open(b, events, view) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) p.errs.push(m.text()); });
  await p.clock.install({time: NOW}); await p.goto(URL);
  await p.evaluate(([pr, ev]) => { localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); localStorage.setItem('famille.local.events', JSON.stringify(ev)); localStorage.setItem('famille.local.settings', JSON.stringify({names: {a: 'Papa', b: 'Maman', c: 'Léa'}})); }, [prefs(view || 'cal'), events]);
  await p.reload(); await p.waitForTimeout(400); return p;
}
const cal = p => p.textContent('#calbody');
(async () => {
  const b = await chromium.launch();

  // 1. création d'une série en une fois : sport chaque samedi jusqu'au 9 janvier
  let p = await open(b, []);
  await p.click('[data-action=newEvent]'); await p.waitForTimeout(200);
  await p.fill('input[name=title]', 'Foot'); await p.fill('input[name=date]', '2026-12-12'); await p.fill('input[name=time]', '14:00');
  await p.click('.sheet label.opt:has(input[name=who][value=c])');
  await p.click('.sheet label.opt:has(input[name=rep][value=weekly])'); await p.fill('input[name=until]', '2027-01-09');
  await p.fill('input[name=place]', 'Stade municipal'); await p.fill('input[name=note]', 'Prendre la gourde');
  await p.selectOption('select[name=takes]', 'a'); await p.selectOption('select[name=brings]', 'b');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  let evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1, 'série : un seul enregistrement pour toute la série');
  const s = evs[0] || {};
  ok(s.rec && s.rec.freq === 'weekly' && s.rec.until === '2027-01-09' && s.recurring === true, 'série : répétition chaque semaine jusqu\'au 9 janvier (' + JSON.stringify(s.rec) + ')');
  ok(s.place === 'Stade municipal' && s.note === 'Prendre la gourde' && s.takes === 'a' && s.brings === 'b', 'série : lieu, note, qui emmène, qui ramène');
  let t = await cal(p);
  ok(['samedi 12 décembre', 'samedi 19 décembre', 'samedi 26 décembre', 'samedi 2 janvier', 'samedi 9 janvier'].every(d => t.includes(d)) && !t.includes('samedi 16 janvier'), 'liste : 5 occurrences, pas de 6e après la date de fin');
  ok(/Stade municipal/.test(t) && /Papa emmène/.test(t) && /Maman ramène/.test(t), 'affichage : lieu, « Papa emmène », « Maman ramène »');
  await p.context().close();

  // 2. exception d'une occurrence sans casser la série
  const series = () => ({id: 'ev1', title: 'École', date: '2026-12-07', time: '08:30', who: 'c', rec: {freq: 'weekly'}, recurring: true, place: 'École Jean Moulin', takes: 'a', brings: 'b', by: 'a'});
  p = await open(b, [series()]);
  await p.click('#calbody [data-action=editEvent][data-occ="2026-12-14"]'); await p.waitForTimeout(250);
  ok(/Cette occurrence seulement/.test(await p.textContent('.sheet')) && /Toute la série/.test(await p.textContent('.sheet')), 'modifier : choix clair « cette occurrence » ou « toute la série »');
  await p.click('.sheet [data-action=scope][data-s=one]'); await p.waitForTimeout(250);
  await p.fill('input[name=time]', '10:00'); await p.fill('input[name=place]', 'Sortie scolaire'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1 && evs[0].over && evs[0].over['2026-12-14'] && evs[0].over['2026-12-14'].time === '10:00', 'exception enregistrée pour le 14 décembre seulement');
  ok(evs[0].time === '08:30' && evs[0].place === 'École Jean Moulin' && !evs[0].skip, 'la série garde ses valeurs');
  t = await cal(p);
  ok(/10:00/.test(t) && /Sortie scolaire/.test(t) && /08:30/.test(t), 'affichage : le 14 à 10:00, les autres à 08:30');
  // déplacer une occurrence
  await p.click('#calbody [data-action=editEvent][data-occ="2026-12-21"]'); await p.click('.sheet [data-action=scope][data-s=one]'); await p.waitForTimeout(200);
  await p.fill('input[name=date]', '2026-12-22'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  t = await cal(p);
  ok(!!(await p.$('#calbody [data-action=editEvent][data-occ="2026-12-21"]')) && /mardi 22 décembre/.test(t) && !/lundi 21 décembre/.test(t), 'occurrence déplacée : plus le 21, présente le 22');
  // modifier toute la série
  await p.click('#calbody [data-action=editEvent][data-occ="2026-12-28"]'); await p.click('.sheet [data-action=scope][data-s=series]'); await p.waitForTimeout(250);
  await p.fill('input[name=time]', '08:45'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1 && evs[0].time === '08:45' && evs[0].over && evs[0].over['2026-12-14'], 'toute la série modifiée, exceptions conservées');
  ok(evs[0].rec && evs[0].rec.freq === 'weekly', 'la répétition est conservée');
  await p.context().close();

  // 3. suppression : une occurrence, celle-ci et les suivantes, toute la série
  p = await open(b, [series()]);
  const del = async (occ, scope) => { await p.click('#calbody [data-action=editEvent][data-occ="' + occ + '"]'); await p.click('.sheet [data-action=scope][data-s=one]'); await p.waitForTimeout(200); await p.click('.sheet [data-action=sheetDelete]'); await p.waitForTimeout(250); await p.click('.sheet [data-action=delScope][data-s=' + scope + ']'); await p.waitForTimeout(400); };
  await del('2026-12-14', 'one');
  evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1 && evs[0].skip && evs[0].skip.join() === '2026-12-14', 'une occurrence supprimée : ajoutée à skip, série intacte');
  t = await cal(p); ok(!t.includes('lundi 14 décembre') && t.includes('lundi 21 décembre'), 'liste : le 14 a disparu, le 21 reste');
  await p.click('#toast [data-action=undo]'); await p.waitForTimeout(400);
  ok(!((await ls(p, 'famille.local.events'))[0].skip || []).length, '« Annuler » rétablit l\'occurrence');
  await del('2026-12-28', 'following');
  evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1 && evs[0].rec.until === '2026-12-27', 'celle-ci et les suivantes : la série s\'arrête la veille (' + (evs[0].rec && evs[0].rec.until) + ')');
  t = await cal(p); ok(t.includes('lundi 21 décembre') && !t.includes('lundi 28 décembre'), 'liste : plus rien à partir du 28');
  await del('2026-12-21', 'all');
  ok((await ls(p, 'famille.local.events')).length === 0, 'toute la série supprimée');
  await p.click('#toast [data-action=undo]'); await p.waitForTimeout(400);
  ok((await ls(p, 'famille.local.events')).length === 1, '« Annuler » rétablit la série');
  ok(p.errs.length === 0, 'aucune erreur : ' + p.errs.join('|')); await p.context().close();

  // 4. événement simple : aucun changement (ni répétition, ni choix de portée)
  p = await open(b, [{id: 'x1', title: 'Dentiste', date: '2026-12-21', time: '09:00', who: 'b', by: 'a'}]);
  await p.click('#calbody [data-action=editEvent]'); await p.waitForTimeout(250);
  ok(!!(await p.$('input[name=title]')) && !(await p.$('[data-action=scope]')), 'événement simple : on ouvre directement la fiche');
  await p.fill('input[name=place]', 'Cabinet'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  evs = await ls(p, 'famille.local.events');
  ok(evs.length === 1 && evs[0].place === 'Cabinet' && !evs[0].rec && !evs[0].recurring, 'événement simple : lieu ajouté, toujours sans répétition');
  await p.click('#calbody [data-action=editEvent]'); await p.click('.sheet [data-action=sheetDelete]'); await p.waitForTimeout(400);
  ok((await ls(p, 'famille.local.events')).length === 0, 'événement simple : suppression directe');
  await p.context().close();

  // 5. accueil : prochains rendez-vous = occurrences ; mois : points de couleur
  p = await open(b, [series()], 'home');
  ok(/École/.test(await p.textContent('#homebody')) && /lun\./i.test(await p.textContent('#homebody')), 'accueil : prochaine occurrence de la série');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'cal'; pr.calMode = 'month'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(400);
  ok((await p.$$('.day .dots i')).length >= 3, 'mois : plusieurs jours marqués par la série (' + (await p.$$('.day .dots i')).length + ')');
  await p.context().close();

  console.log(bad ? 'ÉCHECS : ' + bad : 'TOUT PASSE'); await b.close(); process.exit(bad ? 1 : 0);
})();
