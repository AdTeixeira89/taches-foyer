// Tests des palettes colorées : sélecteur avec vignettes, jour / nuit / automatique, mémorisation par appareil, couleurs de sens inchangées.
// Lancer : PW=$(npm root -g)/playwright node tests/themes.local.js
const { chromium } = require(process.env.PW || 'playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/const FIREBASE_CONFIG = \{[\s\S]*?\n\};/, 'const FIREBASE_CONFIG = null;');
const TMP = path.join(os.tmpdir(), 'family-play-local-test-theme.html'); fs.writeFileSync(TMP, SRC);
const URL = 'file://' + TMP;
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + m); };
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const NAMES = {a: 'Papa', b: 'Maman', c: 'Enfant 1'};
async function open(b, o) {
  o = o || {};
  const ctx = o.ctx || await b.newContext({viewport: {width: 390, height: 844}, colorScheme: o.scheme || 'light'});
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) p.errs.push(m.text()); });
  await p.clock.install({time: NOW}); await p.goto(URL);
  await p.evaluate(([o, names]) => {
    localStorage.setItem('famille.prefs.v1', JSON.stringify(Object.assign({meSet: true, me: 'a', view: 'home', fx: {anim: false, sound: false, chosen: true}}, o.prefs || {})));
    localStorage.setItem('famille.local.settings', JSON.stringify({names}));
  }, [{prefs: o.prefs}, NAMES]);
  await p.reload(); await p.waitForTimeout(350); return p;
}
const v = (p, name) => p.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const bg = p => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const openSettings = async p => { await p.click('[data-action=menu]'); await p.click('.sheet [data-action=settings]'); await p.waitForTimeout(250); };
const prefs = p => p.evaluate(() => JSON.parse(localStorage.getItem('famille.prefs.v1')));
(async () => {
  const b = await chromium.launch();

  // 1. par défaut : l'apparence d'origine, rien n'est forcé
  let p = await open(b);
  ok(await p.evaluate(() => !document.documentElement.hasAttribute('data-palette')), 'par défaut : aucune palette forcée (apparence d’origine)');
  ok(await v(p, '--primary') === '#6c4cf1', 'par défaut : violet d’origine');
  await openSettings(p);
  const names = await p.evaluate(() => Array.from(document.querySelectorAll('.pal-o b')).map(x => x.textContent));
  ok(JSON.stringify(names) === JSON.stringify(['Violet d’origine', 'Soleil Corail', 'Forêt Menthe', 'Océan Bonbon']), 'sélecteur : quatre vignettes (' + names.join(', ') + ')');
  ok(await p.evaluate(() => document.querySelectorAll('.pal-o .pth').length === 4 && Array.from(document.querySelectorAll('.pal-o .pth')).every(t => t.getBoundingClientRect().height > 40)), 'sélecteur : chaque vignette montre un aperçu (fond, bandeau, carte, bouton)');
  ok(await p.evaluate(() => /Jour|Nuit|Automatique/.test(document.querySelector('.seg input[name=theme]').closest('.fld').textContent)) && await p.evaluate(() => ['auto', 'light', 'dark'].every(x => !!document.querySelector('input[name=theme][value=' + x + ']'))), 'sélecteur : Jour, Nuit, Automatique');
  const thumb0 = await p.evaluate(() => document.querySelector('.pal-o:nth-child(2) .pth').style.background);
  ok(/rgb\(255, 247, 241\)/.test(thumb0), 'vignette Soleil Corail : fond de la palette du jour (' + thumb0 + ')');

  // 2. choisir chaque palette, en jour : application immédiate et mémorisation
  const PRIM = {soleil: '#c23b22', foret: '#13705a', ocean: '#1c5fcf'};
  for (const k of Object.keys(PRIM)) {
    await p.click('.pal-o:has(input[value=' + k + '])'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => document.documentElement.getAttribute('data-palette')) === k && await v(p, '--primary') === PRIM[k], 'palette ' + k + ' : appliquée tout de suite (' + await v(p, '--primary') + ')');
  }
  ok((await prefs(p)).palette === 'ocean', 'palette : choix gardé dans les préférences de cet appareil');
  const settingsDoc = await p.evaluate(() => localStorage.getItem('famille.local.settings'));
  ok(!/palette|ocean/.test(settingsDoc), 'palette : rien n’est écrit dans les réglages partagés de la famille (choix propre à chaque appareil)');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(350);
  ok(await p.evaluate(() => document.documentElement.getAttribute('data-palette')) === 'ocean' && await v(p, '--primary') === '#1c5fcf', 'palette : retrouvée après rechargement');
  ok(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').getAttribute('content')) === '#1c5fcf', 'palette : couleur de la barre du navigateur suivie');

  // 3. nuit forcée : la palette passe en version nuit, les vignettes aussi
  await openSettings(p);
  await p.click('label.opt:has(input[name=theme][value=dark])'); await p.waitForTimeout(200);
  ok(await v(p, '--bg') === '#0c1525' && await v(p, '--primary') === '#7db8ff', 'nuit : Océan Bonbon en version nuit (' + await v(p, '--bg') + ')');
  ok(await p.evaluate(() => /rgb\(12, 21, 37\)/.test(document.querySelector('.pal-o:has(input[value=ocean]) .pth').style.background)), 'nuit : les vignettes montrent aussi la version nuit');
  await p.click('.pal-o:has(input[value=foret])'); await p.waitForTimeout(150);
  ok(await v(p, '--bg') === '#0e1916', 'nuit : Forêt Menthe en version nuit');
  await p.click('.pal-o:has(input[value=soleil])'); await p.waitForTimeout(150);
  ok(await v(p, '--bg') === '#1e1311', 'nuit : Soleil Corail en version nuit');
  await p.click('label.opt:has(input[name=theme][value=light])'); await p.waitForTimeout(150);
  ok(await v(p, '--bg') === '#fff7f1', 'jour : Soleil Corail en version jour');
  await p.context().close();

  // 4. automatique : suit le téléphone (clair puis sombre)
  p = await open(b, {prefs: {palette: 'foret'}, scheme: 'light'});
  ok(await v(p, '--bg') === '#f0f9f4', 'automatique, téléphone en mode clair : Forêt Menthe jour');
  await p.emulateMedia({colorScheme: 'dark'}); await p.waitForTimeout(150);
  ok(await v(p, '--bg') === '#0e1916', 'automatique, téléphone passé en mode sombre : Forêt Menthe nuit');
  await p.context().close();
  p = await open(b, {prefs: {palette: 'foret', theme: 'light'}, scheme: 'dark'});
  ok(await v(p, '--bg') === '#f0f9f4', 'jour forcé : le jour reste jour même si le téléphone est en mode sombre');
  await p.context().close();

  // 5. couleurs de sens : points, jokers, ticket, retard, champion, personnes ne changent pas d'une palette à l'autre
  const sem = async pal => { const q = await open(b, {prefs: {palette: pal}}); const r = await q.evaluate(() => { const cs = getComputedStyle(document.documentElement); return ['--gold', '--c-a', '--c-b', '--c-c', '--done'].map(n => cs.getPropertyValue(n).trim()).join('|'); }); await q.context().close(); return r; };
  const s0 = await sem(''), s1 = await sem('soleil'), s2 = await sem('foret'), s3 = await sem('ocean');
  ok(s0 === s1 && s1 === s2 && s2 === s3, 'couleurs de sens (or des points, couleurs des personnes) : identiques dans toutes les palettes (' + s0 + ')');
  // ... et l'étiquette des points reste dorée, quelle que soit la palette
  p = await open(b, {prefs: {palette: 'soleil', view: 'tasks'}});
  ok(await p.evaluate(() => { const e = document.createElement('span'); e.className = 'pill pts'; e.textContent = '5 pts'; document.body.appendChild(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; }) === await (async () => { const q = await open(b, {prefs: {view: 'tasks'}}); const c = await q.evaluate(() => { const e = document.createElement('span'); e.className = 'pill pts'; e.textContent = '5 pts'; document.body.appendChild(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; }); await q.context().close(); return c; })(), 'étiquette des points : même fond doré en Soleil Corail et en apparence d’origine');
  await p.context().close();

  // 6. par appareil : un autre téléphone garde son apparence
  const c1 = await b.newContext({viewport: {width: 390, height: 844}}), c2 = await b.newContext({viewport: {width: 390, height: 844}});
  const pa = await open(b, {ctx: c1, prefs: {palette: 'soleil'}}), pb = await open(b, {ctx: c2});
  ok(await v(pa, '--primary') === '#c23b22' && await v(pb, '--primary') === '#6c4cf1', 'par appareil : un téléphone en Soleil Corail, l’autre garde l’apparence d’origine');
  await c1.close(); await c2.close();

  // 7. palette inconnue (ancienne ou abîmée) : retour à l'apparence d'origine, sans erreur
  p = await open(b, {prefs: {palette: 'inconnue'}});
  ok(await p.evaluate(() => !document.documentElement.hasAttribute('data-palette')) && await v(p, '--primary') === '#6c4cf1' && p.errs.length === 0, 'palette inconnue : apparence d’origine, aucune erreur (' + p.errs.join('|') + ')');
  await p.context().close();

  await b.close();
  console.log(bad ? '\n' + bad + ' échec(s)' : '\nTout est bon');
  process.exit(bad ? 1 : 0);
})();
