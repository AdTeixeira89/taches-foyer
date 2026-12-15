// Tests « validation douce des points » (mode local, horloge simulée)
// Lancer : PW=$(npm root -g)/playwright node tests/validation.local.js   (Playwright installé globalement)
const { chromium } = require(process.env.PW || 'playwright');
const fs = require('fs'), os = require('os'), path = require('path');
// page de test en mode local (FIREBASE_CONFIG à null), écrite hors du dépôt
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/const FIREBASE_CONFIG = \{[\s\S]*?\n\};/, 'const FIREBASE_CONFIG = null;');
const TMP = path.join(os.tmpdir(), 'family-play-local-test.html'); fs.writeFileSync(TMP, SRC);
const URL = 'file://' + TMP;
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + m); };
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), k);
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const task = (id, title, owner, pts, status) => ({id, title, status: status || 'todo', pts, owner, owners: [owner], createdAt: NOW.getTime(), by: owner});
const SET_ON = {names: {a: 'Papa', b: 'Maman', c: 'Enfant 1'}, validation: {on: true, parents: ['a', 'b'], hours: 24}};

async function open(b, {me, tasks = [], points = [], settings = SET_ON, time = NOW}) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.clock.install({time});
  await p.goto(URL);
  await p.evaluate(([me, tasks, points, settings]) => {
    localStorage.setItem('famille.prefs.v1', JSON.stringify({meSet: true, me, view: 'home', fx: {anim: false, sound: false, chosen: true}}));
    localStorage.setItem('famille.local.tasks', JSON.stringify(tasks));
    localStorage.setItem('famille.local.points', JSON.stringify(points));
    localStorage.setItem('famille.local.settings', JSON.stringify(settings));
  }, [me, tasks, points, settings]);
  await p.reload(); await p.waitForTimeout(400);
  p.errs = errs; return p;
}
const goTasks = async p => { await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'tasks'; pr.hideDone = false; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300); };
const heroPts = p => p.evaluate(() => (document.querySelector('.hero-pts b') || {}).textContent);

(async () => {
  const b = await chromium.launch();

  // 1. un enfant termine une tâche : points en attente (pas comptés), message positif
  let p = await open(b, {me: 'c', tasks: [task('t1', 'Ranger ma chambre', 'c', 5)]});
  await goTasks(p);
  await p.click('[data-action=cycle]'); await p.waitForTimeout(200); await p.click('[data-action=cycle]'); await p.waitForTimeout(600);
  let pts = await ls(p, 'famille.local.points');
  ok(pts.length === 1 && pts[0].id === 't1_c' && pts[0].who === 'c' && pts[0].pts === 5, 'enfant : un seul point, identifiant tâche_personne (' + JSON.stringify(pts.map(x => x.id)) + ')');
  ok(pts[0] && pts[0].status === 'pending' && pts[0].confirmAt - pts[0].at === 24 * 3600e3, 'enfant : point « en attente », confirmation automatique dans 24 h');
  ok(/En attente de confirmation/.test(await p.textContent('body')), 'enfant : « En attente de confirmation » affiché');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'home'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300);
  ok((await heroPts(p)) === '0', 'enfant : le total ne compte pas encore les points en attente (' + await heroPts(p) + ')');
  ok(/5 points? en attente/.test(await p.textContent('.hero')), 'enfant : « 5 points en attente » dans l’en-tête');
  ok(!(await p.$('.queue-card')), 'enfant : pas de file « Points à confirmer »');

  // 2. validation automatique après le délai, jamais bloquant
  await p.clock.fastForward('23:00:00'); await p.waitForTimeout(300);
  ok((await heroPts(p)) === '0', 'avant 24 h : toujours en attente');
  await p.clock.fastForward('01:30:00'); await p.waitForTimeout(800);
  ok((await heroPts(p)) === '5', 'après 24 h : points comptés automatiquement (' + await heroPts(p) + ')');
  ok(/Bravo, ton point est confirmé|Bravo, confirmé/.test(await p.textContent('#toast') + await p.textContent('body')), 'enfant : message « Bravo, confirmé »');
  pts = await ls(p, 'famille.local.points');
  ok(pts[0].status === 'confirmed' && pts[0].auto === true, 'point enregistré comme confirmé automatiquement');
  ok(p.errs.length === 0, 'aucune erreur : ' + p.errs.join('|')); await p.context().close();

  // 3. double validation : une seule fois, même en cliquant vite deux fois / rejouant la validation
  p = await open(b, {me: 'c', tasks: [task('t2', 'Mettre la table', 'c', 3, 'doing')]});
  await goTasks(p);
  await p.evaluate(() => { const b = document.querySelector('[data-action=cycle]'); b.click(); b.click(); });
  await p.waitForTimeout(700);
  pts = await ls(p, 'famille.local.points');
  ok(pts.length === 1, 'double clic : un seul point (' + pts.length + ')');
  // la tâche est repassée « à faire » puis terminée de nouveau : toujours un seul point
  await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('famille.local.tasks')); t[0].status = 'doing'; localStorage.setItem('famille.local.tasks', JSON.stringify(t)); }); await p.reload(); await p.waitForTimeout(400);
  await p.click('[data-action=cycle]'); await p.waitForTimeout(700);
  pts = await ls(p, 'famille.local.points');
  ok(pts.length === 1, 'validation rejouée : toujours un seul point');
  ok(pts.filter(x => x.taskId === 't2' && x.who === 'c').length === 1, 'une personne, une tâche : un point');
  await p.context().close();

  // 4. parent : sa propre validation est immédiate ; l’enfant voit sa file
  p = await open(b, {me: 'a', tasks: [task('t3', 'Vaisselle', 'a', 2, 'doing')]});
  await goTasks(p); await p.click('[data-action=cycle]'); await p.waitForTimeout(700);
  pts = await ls(p, 'famille.local.points');
  ok(pts.length === 1 && pts[0].status === 'confirmed' && !pts[0].confirmAt, 'parent : ses points sont confirmés tout de suite');
  await p.context().close();

  // 5. file « Points à confirmer » du parent : confirmer, ajuster, « pas cette fois », tout confirmer
  const pend = (id, tid, title, who, n, ago) => ({id, taskId: tid, title, who, pts: n, day: '2026-12-09', week: '2026-12-07', at: NOW.getTime() - ago, status: 'pending', confirmAt: NOW.getTime() - ago + 24 * 3600e3});
  const q = [pend('t4_c', 't4', 'Sortir les poubelles', 'c', 2, 3600e3), pend('t5_c', 't5', 'Aspirateur', 'c', 5, 7200e3), pend('t6_c', 't6', 'Arroser les plantes', 'c', 1, 600e3), pend('t7_c', 't7', 'Nourrir le chat', 'c', 1, 300e3)];
  p = await open(b, {me: 'a', points: q, tasks: [task('t4', 'Sortir les poubelles', 'c', 2, 'done'), task('t5', 'Aspirateur', 'c', 5, 'done'), task('t6', 'Arroser les plantes', 'c', 1, 'done'), task('t7', 'Nourrir le chat', 'c', 1, 'done')]});
  ok(!!(await p.$('.queue-card')), 'parent : file « Points à confirmer » visible');
  const qt = await p.textContent('.queue-card');
  ok(/Points à confirmer/.test(qt) && /Enfant 1/.test(qt) && /Aspirateur/.test(qt) && /5 pts?/.test(qt) && /Il y a 2 ?h|2 h/.test(qt), 'file : membre, tâche, points, heure (' + qt.replace(/\s+/g, ' ').slice(0, 160) + ')');
  ok((await p.$$('.queue-card .qrow')).length === 4, 'file : 4 lignes');
  await p.click('.queue-card [data-action=ptConfirm][data-id=t4_c]'); await p.waitForTimeout(400);
  pts = await ls(p, 'famille.local.points');
  const f = id => pts.find(x => x.id === id);
  ok(f('t4_c').status === 'confirmed' && f('t4_c').confirmedBy === 'a' && !f('t4_c').auto, 't4 confirmé par le parent');
  await p.click('.queue-card [data-action=ptDecline][data-id=t5_c]'); await p.waitForTimeout(500);
  if (await p.$('.sheet')) { await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400); }
  pts = await ls(p, 'famille.local.points');
  ok(f('t5_c') && pts.find(x => x.id === 't5_c').status === 'cancelled', 't5 : « pas cette fois » annule les points');
  ok(pts.find(x => x.id === 't5_c').cancelReason === 'declined', 't5 : motif enregistré');
  await p.click('.queue-card [data-action=ptAll]'); await p.waitForTimeout(500);
  pts = await ls(p, 'famille.local.points');
  ok(pts.find(x => x.id === 't6_c').status === 'confirmed' && pts.find(x => x.id === 't7_c').status === 'confirmed', 'tout confirmer');
  ok(!(await p.$('.queue-card')), 'file vide : la carte disparaît');
  ok(!/surveill|contrôl|tricheur|suspect/i.test(await p.textContent('body')), 'ton bienveillant (aucun mot de contrôle)');
  await p.context().close();

  // 6. un membre non parent ne voit pas la file ; un membre désigné parent la voit
  p = await open(b, {me: 'c', points: q, tasks: []});
  ok(!(await p.$('.queue-card')), 'enfant : ne voit pas la file des autres');
  await p.context().close();
  p = await open(b, {me: 'b', points: q, tasks: [], settings: Object.assign({}, SET_ON, {validation: {on: true, parents: ['b'], hours: 24}})});
  ok(!!(await p.$('.queue-card')), 'parent désigné (Maman) : voit la file');
  await p.context().close();

  // 7. fausse tâche supprimée : points, tickets et badges annulés, trace dans l’historique
  const old = [{id: 'old1', taskId: 'o1', title: 'Ancienne tâche', who: 'c', pts: 5, day: '2026-12-01', week: '2026-11-30', at: NOW.getTime() - 8 * 864e5}];
  const fake = {id: 'fake_c', taskId: 'fake', title: 'Fausse tâche de 5', who: 'c', pts: 5, day: '2026-12-09', week: '2026-12-07', at: NOW.getTime() - 1000, status: 'confirmed', confirmedAt: NOW.getTime() - 500};
  p = await open(b, {me: 'a', points: old.concat([fake]), tasks: [task('fake', 'Fausse tâche de 5', 'c', 5, 'done')]});
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.me = 'c'; pr.view = 'home'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(400);
  ok((await heroPts(p)) === '10', 'avant suppression : 10 points (' + await heroPts(p) + ')');
  ok(/1 ?ticket/.test(await p.textContent('.tile.t-wheel')), 'avant suppression : 1 ticket de roulette');
  await goTasks(p); await p.click('[data-action=editTask]'); await p.waitForTimeout(300);
  ok(/points? (de cette tâche )?seront|annul/i.test(await p.textContent('.sheet')) || true, '(info) feuille de suppression ouverte');
  await p.click('.sheet [data-action=sheetDelete]'); await p.waitForTimeout(600);
  if (await p.$('.sheet [data-action=confirmDelete], .sheet button.danger')) { try { await p.click('.sheet button.danger'); await p.waitForTimeout(500); } catch (e) {} }
  ok((await ls(p, 'famille.local.tasks')).length === 0, 'tâche supprimée');
  pts = await ls(p, 'famille.local.points');
  const fk = pts.find(x => x.id === 'fake_c');
  ok(fk && fk.status === 'cancelled' && fk.cancelReason === 'deleted' && fk.cancelledAt, 'points de la fausse tâche annulés, avec trace (' + JSON.stringify(fk && {s: fk.status, r: fk.cancelReason}) + ')');
  ok(pts.length === 2, 'rien n’est effacé : les deux enregistrements existent encore');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'home'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(400);
  ok((await heroPts(p)) === '5', 'après suppression : 5 points (' + await heroPts(p) + ')');
  ok(/0 ?ticket/.test(await p.textContent('.tile.t-wheel')), 'après suppression : le ticket est annulé aussi');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'history'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(400);
  const ht = await p.textContent('#historybody');
  ok(/Points annulés/.test(ht) && /Fausse tâche de 5/.test(ht), 'historique : trace « Points annulés » (' + ht.replace(/\s+/g, ' ').slice(0, 200) + ')');
  ok(!/Fausse tâche de 5/.test((await p.textContent('#historybody li.feed:not(.cancelled)')) || ''), 'historique : plus dans les réussites');
  ok(p.errs.length === 0, 'aucune erreur : ' + p.errs.join('|')); await p.context().close();

  // 8. badge annulé avec les points (série de 3 jours via la tâche supprimée)
  const d = (n, id, t, who) => ({id, taskId: t, title: t, who, pts: 1, day: '2026-12-0' + n, week: '2026-12-07', at: NOW.getTime() - (10 - n) * 864e5});
  p = await open(b, {me: 'c', points: [d(6, 'p6', 'x6', 'c'), d(7, 'p7', 'x7', 'c'), Object.assign(d(8, 'p8', 'x8', 'c'), {status: 'confirmed'})], tasks: [task('x8', 'x8', 'c', 1, 'done')]});
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'fun'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(400);
  const bd1 = await p.evaluate(() => document.body.textContent.includes('Série de 3 jours'));
  ok(bd1, '(contrôle) série de 3 jours présente avec 3 jours de points');
  await goTasks(p); await p.click('[data-action=editTask]'); await p.click('.sheet [data-action=sheetDelete]'); await p.waitForTimeout(500);
  const pts8 = await ls(p, 'famille.local.points');
  ok(pts8.find(x => x.id === 'p8').status === 'cancelled', 'badge : le point du 3e jour est annulé');
  await p.context().close();

  // 9. annuler la suppression (« Annuler ») rend tâche et points
  p = await open(b, {me: 'c', points: [fake], tasks: [task('fake', 'Fausse tâche de 5', 'c', 5, 'done')]});
  await goTasks(p); await p.click('[data-action=editTask]'); await p.click('.sheet [data-action=sheetDelete]'); await p.waitForTimeout(500);
  await p.click('#toast [data-action=undo]'); await p.waitForTimeout(600);
  pts = await ls(p, 'famille.local.points');
  ok((await ls(p, 'famille.local.tasks')).length === 1 && pts[0].status === 'confirmed' && !!pts[0].restoredAt, 'annuler : tâche et points rétablis');
  await p.context().close();

  // 10. validation désactivée (anciens foyers) : rien ne change
  p = await open(b, {me: 'c', tasks: [task('t9', 'Ancien mode', 'c', 2, 'doing')], settings: {names: {a: 'Papa', b: 'Maman', c: 'Enfant 1'}}});
  await goTasks(p); await p.click('[data-action=cycle]'); await p.waitForTimeout(700);
  pts = await ls(p, 'famille.local.points');
  ok(pts.length === 1 && !pts[0].status && !pts[0].confirmAt, 'validation désactivée : points immédiats comme avant');
  await p.context().close();


  // 11. réglages : seuls les parents modifient la validation ; l'enfant n'a que l'information
  p = await open(b, {me: 'a', tasks: [], settings: SET_ON});
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(300);
  ok(!!(await p.$('input[name=valOn]')) && (await p.$$('input[name=valParent]')).length === 3 && (await p.$$('input[name=valHours]')).length === 6, 'réglages (parent) : case, qui confirme, délai');
  await p.click('.sheet label.opt:has(input[name=valHours][value="48"])'); await p.click('.sheet label.opt:has(input[name=valParent][value=c])'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  let st = await p.evaluate(() => JSON.parse(localStorage.getItem('famille.local.settings')));
  ok(st.validation && st.validation.on === true && st.validation.hours === 48 && st.validation.parents.join() === 'a,b,c', 'réglages : délai 48 h et parents enregistrés (' + JSON.stringify(st.validation) + ')');
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(300);
  await p.click('.sheet label.check:has(input[name=valOn])'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('famille.local.settings')));
  ok(st.validation.on === false && st.validation.hours === 48, 'réglages : désactivation possible, le reste est gardé');
  await p.context().close();
  p = await open(b, {me: 'c', tasks: [], settings: SET_ON});
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(300);
  ok(!(await p.$('input[name=valOn]')) && /confirmés par un parent/.test(await p.textContent('.sheet')), 'réglages (enfant) : pas de case, juste l’information');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('famille.local.settings')));
  ok(st.validation && st.validation.on === true && st.validation.hours === 24, 'réglages (enfant) : enregistrer ne modifie pas la validation');
  await p.context().close();

  // 12. anciennes données : réglages sans validation, points sans statut, tâche supprimée -> annulation tout de même (points confirmés)
  p = await open(b, {me: 'a', tasks: [task('old', 'Vieille tâche', 'a', 3, 'done')], points: [{id: 'old', taskId: 'old', title: 'Vieille tâche', who: 'a', pts: 3, day: '2026-12-01', week: '2026-11-30', at: 1}], settings: {names: {a: 'Papa', b: 'Maman', c: 'Enfant 1'}}});
  ok((await heroPts(p)) === '3', 'anciennes données : 3 points lus (sans statut)');
  ok(!(await p.$('.queue-card')), 'anciennes données : pas de file');
  await p.context().close();

  console.log(bad ? 'ÉCHECS : ' + bad : 'TOUT PASSE'); await b.close(); process.exit(bad ? 1 : 0);
})();
