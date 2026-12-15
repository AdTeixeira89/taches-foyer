// Tests avatars : galerie (12 animaux, 10 personnes, photo, couleur), animations au repos et sur événement
// (clin d'œil + sourire, petit saut avec étoiles), réglages qui les coupent. Mode local, horloge simulée.
// Lancer : PW=$(npm root -g)/playwright node tests/avatars.local.js
const { chromium } = require(process.env.PW || 'playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/const FIREBASE_CONFIG = \{[\s\S]*?\n\};/, 'const FIREBASE_CONFIG = null;');
const TMP = path.join(os.tmpdir(), 'family-play-local-test-av.html'); fs.writeFileSync(TMP, SRC);
const URL = 'file://' + TMP;
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + m); };
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), k);
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const task = (id, title, owner, pts, status) => ({id, title, status: status || 'todo', pts, owner, owners: [owner], createdAt: NOW.getTime(), by: owner});
const pt = (id, who, pts) => ({id: id + '_' + who, taskId: id, title: id, who, pts, day: '2026-12-08', week: '2026-12-07', at: NOW.getTime() - 86400e3, status: 'confirmed'});
const NAMES = {a: 'Papa', b: 'Maman', c: 'Enfant 1'};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function open(b, o) {
  o = o || {};
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, reducedMotion: o.reduce ? 'reduce' : 'no-preference'});
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) p.errs.push(m.text()); });
  // compte combien de fois chaque avatar reçoit « wink » ou « cheer » (une fois par événement, pas à chaque redessin)
  await p.addInitScript(() => {
    window.__ev = {}; const per = new WeakMap();
    new MutationObserver(ms => ms.forEach(m => {
      const el = m.target, who = el.dataset && el.dataset.who; if (!who) return;
      ['wink', 'cheer'].forEach(k => {
        if (!el.classList.contains(k) || (m.oldValue || '').split(' ').includes(k)) return;
        const c = per.get(el) || {}; c[k] = (c[k] || 0) + 1; per.set(el, c);
        window.__ev[who + ':' + k] = Math.max(window.__ev[who + ':' + k] || 0, c[k]);   // un même avatar affiché à plusieurs endroits compte pour un seul événement
      });
    })).observe(document, {subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true});
  });
  await p.clock.install({time: NOW}); await p.goto(URL);
  await p.evaluate(([o, names]) => {
    localStorage.setItem('famille.prefs.v1', JSON.stringify({meSet: true, me: o.me || 'c', view: o.view || 'home', fx: {anim: o.anim !== false, sound: false, chosen: true}}));
    localStorage.setItem('famille.local.settings', JSON.stringify(o.settings || {names}));
    localStorage.setItem('famille.local.tasks', JSON.stringify(o.tasks || []));
    localStorage.setItem('famille.local.points', JSON.stringify(o.points || []));
    if (o.photos) localStorage.setItem('famille.local.photos', JSON.stringify(o.photos));
  }, [o, NAMES]);
  await p.reload(); await p.waitForTimeout(400); return p;
}
const ev = p => p.evaluate(() => window.__ev);
const attr = p => p.evaluate(() => document.documentElement.getAttribute('data-avanim'));
const heroAv = p => p.$('.hero .av');
(async () => {
  const b = await chromium.launch();

  // 1. toutes les images : 12 animaux et 10 personnes, deux yeux, un sourire caché
  const kinds = ['fox', 'cat', 'owl', 'bear', 'rabbit', 'panda', 'dog', 'penguin', 'lion', 'frog', 'koala', 'monkey', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10'];
  let p = await open(b);
  let allOk = true, detail = '';
  for (const k of kinds) {
    await p.evaluate(([k, names]) => { localStorage.setItem('famille.local.settings', JSON.stringify({names, avatars: {a: k, b: k, c: k}})); }, [k, NAMES]);
    await p.reload(); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const s = document.querySelector('.hero .av svg'); return s ? [s.querySelectorAll('.ey').length, s.querySelectorAll('.smile').length, s.querySelectorAll('.cheek').length, s.innerHTML.length] : null; });
    if (!r || r[0] !== 2 || r[1] !== 1 || r[2] !== 2 || r[3] < 300) { allOk = false; detail += ' ' + k + ':' + JSON.stringify(r); }
  }
  ok(allOk, '22 avatars (12 animaux + 10 personnes) : deux yeux, un sourire, deux joues chacun' + detail);
  await p.evaluate(names => { localStorage.setItem('famille.local.settings', JSON.stringify({names, avatars: {a: 'inconnu', b: 'owl', c: 'rabbit'}})); }, NAMES);
  await p.reload(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => !!document.querySelector('.hero .av svg .ey')), 'avatar inconnu : retombe sur le renard, sans erreur');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  // 2. galerie dans les Réglages : choix de l'avatar et de la couleur, enregistrés pour toute la famille
  p = await open(b, {me: 'a'});
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]');
  await p.waitForTimeout(300);
  const d = await p.evaluate(() => { const g = document.querySelector('.avpick[data-who="a"]'); return g ? {animals: g.querySelectorAll('input[name=av_a]:not([value=photo]):not([value^=h])').length, people: g.querySelectorAll('input[name=av_a][value^=h]').length, photo: g.querySelectorAll('input[value=photo]').length, cols: g.querySelectorAll('input[name=avc_a]').length} : null; });
  ok(d && d.animals === 12 && d.people === 10 && d.photo === 1 && d.cols === 11, 'galerie : 12 animaux, 10 personnes, photo, 10 couleurs + « par défaut » (' + JSON.stringify(d) + ')');
  ok(await p.isVisible('.avpick[data-who="a"] summary'), 'galerie : repliée par défaut, on la déplie en touchant l’avatar');
  await p.click('.avpick[data-who="a"] summary'); await p.waitForTimeout(150);
  await p.click('.avpick[data-who="a"] label.opt:has(input[value=h4])'); await p.click('.avpick[data-who="a"] label.opt:has(input[name=avc_a][value="3"])');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  let st = await ls(p, 'famille.local.settings');
  ok(st.avatars.a === 'h4' && st.avcol && st.avcol.a === 3, 'galerie : « Homme à la barbe » et fond Menthe enregistrés dans les réglages (' + JSON.stringify([st.avatars.a, st.avcol]) + ')');
  ok(st.names.a === 'Papa' && st.avatars.b && st.avatars.c, 'galerie : prénoms et autres avatars conservés');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.me = 'a'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); });
  await p.reload(); await p.waitForTimeout(300);
  const heroStyle = await p.evaluate(() => { const a = document.querySelector('.hero .av'); return [a.getAttribute('style'), a.querySelector('svg').innerHTML.includes('#a8714b')]; });
  ok(/#18bfae/.test(heroStyle[0]) && heroStyle[1], 'galerie : après rechargement, l’accueil affiche la personne choisie sur fond Menthe');
  // un membre supplémentaire choisit un lion
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(250);
  await p.click('[data-action=addMemberRow]'); await p.waitForTimeout(200);
  await p.fill('.mrow input[type=text]', 'Papi'); await p.click('.mrow .avpick summary'); await p.click('.mrow .avpick label.opt:has(input[value=lion])'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  st = await ls(p, 'famille.local.settings');
  ok(st.members && st.members.length === 1 && st.members[0].avatar === 'lion', 'galerie : un membre ajouté choisit le lion');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  // 3. anciennes données : avatars d'origine, sans couleur choisie
  p = await open(b, {settings: {names: NAMES, avatars: {a: 'fox', b: 'owl', c: 'rabbit'}, members: [{id: 'mabc', name: 'Papi', avatar: 'panda', on: true}]}});
  ok(await p.evaluate(() => !!document.querySelector('.hero .av svg .ey')) && !/#/.test((await heroAv(p).then(e => e.getAttribute('style'))).replace(/var\(--[a-z-]+\)/g, '')), 'anciennes données : avatar d’origine, couleur du membre par défaut');
  await p.context().close();

  // 4. animations au repos : respiration, clignement ; coupées quand il le faut
  p = await open(b);
  ok(await attr(p) === 'on', 'animations : activées par défaut');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av svg')).animationName) === 'avBreathe', 'animations : l’avatar respire doucement au repos');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av svg .ey')).animationName) === 'avBlink', 'animations : l’avatar cligne des yeux');
  await p.context().close();
  p = await open(b, {anim: false});
  ok(await attr(p) === 'off' && await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av svg')).animationName) === 'none', 'réglage de l’appareil « animations coupées » : plus aucun mouvement au repos');
  await p.click('.hero .av'); await p.waitForTimeout(200);
  ok(Object.keys(await ev(p)).length === 0 && !(await p.evaluate(() => document.querySelector('.hero .av').classList.contains('smiling'))), 'réglage de l’appareil : toucher l’avatar ne le fait pas réagir');
  await p.context().close();
  p = await open(b, {reduce: true});
  ok(await attr(p) === 'off' && await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av svg')).animationName) === 'none', 'système en « réduire les animations » : respecté, aucun mouvement');
  await p.click('.hero .av'); await p.waitForTimeout(200);
  ok(Object.keys(await ev(p)).length === 0, 'système en « réduire les animations » : toucher l’avatar ne le fait pas réagir');
  await p.context().close();
  p = await open(b, {settings: {names: NAMES, avAnim: false}});
  ok(await attr(p) === 'off' && await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av svg')).animationName) === 'none', 'réglage de la famille « avatars animés » décoché : tout est calme, même si l’appareil est en animations');
  await p.click('.hero .av'); await p.waitForTimeout(200);
  ok(Object.keys(await ev(p)).length === 0, 'réglage de la famille : toucher l’avatar ne le fait pas réagir');
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(250);
  ok(!(await p.isChecked('input[name=avAnimOn]')), 'réglages : la case « Avatars animés » est décochée');
  await p.check('input[name=avAnimOn]'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  st = await ls(p, 'famille.local.settings');
  ok(st.avAnim === true && await attr(p) === 'on', 'réglages : recocher la case rallume les animations pour la famille');
  await p.context().close();

  // 5. toucher un avatar : clin d'œil et sourire, une fois par toucher
  p = await open(b);
  await p.click('.hero .av'); await p.waitForTimeout(100);
  let cl = await p.evaluate(() => document.querySelector('.hero .av').className);
  ok(/wink/.test(cl) && /smiling/.test(cl), 'toucher : clin d’œil et sourire (' + cl + ')');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av .e2')).animationName) === 'avWink', 'toucher : c’est l’œil droit qui se ferme');
  await p.click('.hero .av'); await p.waitForTimeout(50);
  ok((await ev(p))['c:wink'] === 1, 'toucher : un second toucher pendant le clin d’œil n’en ajoute pas un deuxième');
  await p.clock.fastForward(2500); await p.waitForTimeout(100);
  cl = await p.evaluate(() => document.querySelector('.hero .av').className);
  ok(!/wink|smiling/.test(cl), 'toucher : l’avatar reprend son visage après le clin d’œil');
  await p.context().close();

  // 6. points confirmés : clin d'œil et sourire une seule fois ; ticket : petit saut avec étoiles
  const SET_ON = {names: NAMES, validation: {on: true, parents: ['a', 'b'], hours: 24}};
  p = await open(b, {settings: SET_ON, tasks: [task('t1', 'Ranger ma chambre', 'c', 3)]});
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'tasks'; pr.hideDone = false; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300);
  await p.click('[data-action=cycle]'); await p.waitForTimeout(200); await p.click('[data-action=cycle]'); await p.waitForTimeout(500);
  ok(!(await ev(p))['c:wink'] && !(await ev(p))['c:cheer'], 'points en attente : aucune réaction (rien n’est encore compté)');
  await p.clock.fastForward('25:00:00'); await p.waitForTimeout(800);
  ok((await ev(p))['c:wink'] === 1, 'points confirmés : un clin d’œil et un sourire (' + JSON.stringify(await ev(p)) + ')');
  for (const v of ['home', 'family', 'tasks', 'home']) { await p.evaluate(v => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = v; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }, v); }
  await p.click('#tabs [data-v=family]').catch(() => {}); await p.waitForTimeout(300); await p.click('#tabs [data-v=home]').catch(() => {}); await p.waitForTimeout(300);
  ok((await ev(p))['c:wink'] === 1, 'points confirmés : pas de nouveau clin d’œil quand on change d’écran (une fois par validation)');
  await p.reload(); await p.waitForTimeout(500);
  ok(!(await ev(p))['c:wink'], 'points confirmés : pas de clin d’œil rejoué après un rechargement');
  await p.context().close();

  // ticket de roulette : on passe de 8 à 13 points, un seul saut avec des étoiles
  p = await open(b, {settings: {names: NAMES}, tasks: [task('t9', 'Mettre la table', 'c', 5)], points: [pt('x1', 'c', 3), pt('x2', 'c', 5)]});
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'tasks'; pr.hideDone = false; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300);
  await p.click('[data-action=cycle]'); await p.waitForTimeout(200); await p.click('[data-action=cycle]'); await p.waitForTimeout(500);
  const e2 = await ev(p);
  ok(e2['c:cheer'] === 1 && !e2['c:wink'], 'ticket de roulette gagné : un petit saut (une seule fois) et pas de simple clin d’œil (' + JSON.stringify(e2) + ')');
  ok(await p.evaluate(() => document.querySelectorAll('.av-stars i').length) >= 3, 'ticket de roulette : des étoiles s’envolent');
  await p.clock.fastForward(2000); await p.waitForTimeout(100);
  ok(await p.evaluate(() => document.querySelectorAll('.av-stars').length) === 0, 'étoiles : retirées de la page après l’animation');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();
  // animations coupées : les mêmes événements ne font rien bouger
  p = await open(b, {anim: false, settings: {names: NAMES}, tasks: [task('t9', 'Mettre la table', 'c', 5)], points: [pt('x1', 'c', 3), pt('x2', 'c', 5)]});
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.view = 'tasks'; pr.hideDone = false; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300);
  await p.click('[data-action=cycle]'); await p.waitForTimeout(200); await p.click('[data-action=cycle]'); await p.waitForTimeout(500);
  ok(Object.keys(await ev(p)).length === 0 && await p.evaluate(() => document.querySelectorAll('.av-stars').length) === 0, 'animations coupées : le ticket gagné ne fait bouger aucun avatar, pas d’étoiles');
  await p.context().close();

  // 7. photo : réduite, enregistrée pour le foyer, cadre animé, retirable
  p = await open(b, {me: 'a'});
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(250);
  await p.click('.avpick[data-who="c"] summary');
  ok(await p.isDisabled('.avpick[data-who="c"] input[value=photo]'), 'photo : le choix « photo » est inactif tant qu’il n’y a pas de photo');
  await p.setInputFiles('.avpick[data-who="c"] input[type=file]', {name: 'p.png', mimeType: 'image/png', buffer: PNG}); await p.waitForTimeout(600);
  let ph = await ls(p, 'famille.local.photos');
  ok(Array.isArray(ph) && ph.length === 1 && ph[0].id === 'c' && /^data:image\/jpeg;base64,/.test(ph[0].img) && ph[0].img.length < 20000, 'photo : enregistrée en JPEG réduit (' + (ph && ph[0] ? ph[0].img.length + ' caractères' : 'rien') + ')');
  ok(await p.isChecked('.avpick[data-who="c"] input[value=photo]'), 'photo : choisie tout de suite comme avatar');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  st = await ls(p, 'famille.local.settings');
  ok(st.avatars.c === 'photo', 'photo : avatar « photo » enregistré');
  await p.evaluate(() => { const pr = JSON.parse(localStorage.getItem('famille.prefs.v1')); pr.me = 'c'; localStorage.setItem('famille.prefs.v1', JSON.stringify(pr)); }); await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !!document.querySelector('.hero .av.photo img')), 'photo : affichée dans l’accueil');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av.photo')).animationName) === 'avFrame', 'photo : le cadre s’anime doucement au repos');
  await p.click('.hero .av.photo'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.hero .av.photo')).animationName) === 'avFramePop', 'photo : le cadre « pulse » quand on touche l’avatar');
  await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(250);
  await p.click('.avpick[data-who="c"] summary'); await p.click('[data-action=photoRemove]'); await p.waitForTimeout(400);
  ph = await ls(p, 'famille.local.photos');
  ok(Array.isArray(ph) && ph.length === 0, 'photo : retirée sur demande');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.querySelector('.hero .av.photo') && !!document.querySelector('.hero .av svg .ey')), 'photo retirée : retour à un avatar dessiné');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  await b.close();
  console.log(bad ? '\n' + bad + ' échec(s)' : '\nTout est bon');
  process.exit(bad ? 1 : 0);
})();
