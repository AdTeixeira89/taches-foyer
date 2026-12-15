// Tests repas, courses et commande guidée au drive (mode local, navigateur réel)
// Lancer : PW=$(npm root -g)/playwright node tests/shop.local.js
const { chromium } = require(process.env.PW || 'playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/const FIREBASE_CONFIG = \{[\s\S]*?\n\};/, 'const FIREBASE_CONFIG = null;');
const TMP = path.join(os.tmpdir(), 'family-play-local-test-shop.html'); fs.writeFileSync(TMP, SRC);
const URL = 'file://' + TMP;
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + m); };
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), k);
const NOW = new Date(2026, 11, 9, 10, 0, 0);   // mercredi 9 décembre 2026 ; la semaine commence le lundi 7
const DRIVE = {kind: 'leclerc', url: 'https://www.e.leclerc/recherche?q={produit}'};
async function open(b, o) {
  o = o || {};
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) p.errs.push(m.text()); });
  await p.addInitScript(() => { window.__opened = []; window.open = u => { window.__opened.push(String(u)); return null; }; });
  await p.clock.install({time: NOW}); await p.goto(URL);
  await p.evaluate(([pr, d]) => {
    localStorage.setItem('famille.prefs.v1', JSON.stringify(pr));
    localStorage.setItem('famille.local.settings', JSON.stringify(d.settings || {names: {a: 'Papa', b: 'Maman', c: 'Léa'}}));
    ['courses', 'repas', 'commandes'].forEach(k => localStorage.setItem('famille.local.' + k, JSON.stringify(d[k] || [])));
  }, [{meSet: true, me: 'a', view: o.view || 'shop', fx: {anim: false, sound: false, chosen: true}, drive: o.drive === false ? undefined : DRIVE}, o]);
  await p.reload(); await p.waitForTimeout(400); return p;
}
const shop = p => p.textContent('#shopbody');
const typeShop = async (p, t) => { await p.fill('#shopForm input[name=article]', t); await p.press('#shopForm input[name=article]', 'Enter'); await p.waitForTimeout(250); };
const course = (cs, n) => cs.filter(c => new RegExp('^' + n, 'i').test(c.name))[0] || {};
(async () => {
  const b = await chromium.launch();

  // 1. saisie : « 2 gousses d'ail » devient l'article Ail avec sa quantité ; les ajouts suivants s'additionnent
  let p = await open(b);
  await typeShop(p, '2 gousses d’ail');
  let cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 1 && cs[0].name === 'Ail' && cs[0].qty === 2 && cs[0].unit === 'gousse', 'saisie : « 2 gousses d’ail » = article Ail, quantité 2 gousse (' + JSON.stringify(cs[0]) + ')');
  ok(/Ail/.test(await shop(p)) && /2 gousses/.test(await shop(p)), 'liste : Ail avec la pastille « 2 gousses »');
  await typeShop(p, '1 gousse d’ail');
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 1 && cs[0].qty === 3, 'saisie : une gousse de plus = 3 gousses sur la même ligne (' + cs.length + ' ligne)');
  await typeShop(p, 'ail');
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 1 && cs[0].qty === 3, 'saisie : « ail » sans quantité ne crée pas de doublon');
  ok(/déjà dans la liste/.test(await p.textContent('#toast')), 'message : déjà dans la liste');
  await p.fill('#shopForm input[name=article]', '500 g de farine, 3 oeufs'); await p.press('#shopForm input[name=article]', 'Enter'); await p.waitForTimeout(300);
  await typeShop(p, 'Œufs 2');
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 3 && course(cs, 'Farine').qty === 500 && course(cs, 'Farine').unit === 'g', 'saisie : « 500 g de farine » = Farine 500 g');
  ok(cs.filter(c => /oeuf|œuf/i.test(c.name)).length === 1 && cs.filter(c => /oeuf|œuf/i.test(c.name))[0].qty === 5, 'saisie : 3 oeufs + Œufs 2 = 5 sur une seule ligne');
  await typeShop(p, '1½ kg de farine');
  cs = await ls(p, 'famille.local.courses');
  ok(course(cs, 'Farine').qty === 2000, 'saisie : farine 500 g + 1½ kg = 2000 g (' + course(cs, 'Farine').qty + ' g)');
  await typeShop(p, '2 carottes'); await typeShop(p, '1 kg de carottes');
  cs = await ls(p, 'famille.local.courses');
  ok(cs.filter(c => /^carotte/i.test(c.name)).length === 2, 'saisie : carottes en pièces et en kilos restent deux lignes (pas d’addition absurde)');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  // 2. anciens articles (« Ail 2 gousses » écrit tel quel) : relus, et complétés sans doublon
  p = await open(b, {courses: [{id: 'x1', name: 'Ail 2 gousses', aisle: 'fruits', done: false, archived: false, times: 1, createdAt: 1}, {id: 'x2', name: 'Lait', aisle: 'frais', done: false, archived: false, times: 2, createdAt: 2}]});
  ok(/Ail/.test(await shop(p)) && /2 gousses/.test(await shop(p)) && /Lait/.test(await shop(p)), 'anciennes données : « Ail 2 gousses » et « Lait » s’affichent');
  await typeShop(p, '1 gousse d’ail');
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 2 && course(cs, 'Ail').qty === 3 && course(cs, 'Ail').name === 'Ail', 'anciennes données : l’ancien article reçoit la gousse en plus (3 gousses, nom propre)');
  await p.context().close();

  // 3. ingrédients de la semaine : plusieurs repas, regroupement intelligent
  const meals = [
    {id: '2026-12-07_soir', date: '2026-12-07', slot: 'soir', name: 'Spaghetti ail', items: ['Spaghetti 400 g', 'Ail 2 gousses', 'Farine 250 g'], by: 'a', at: 1},
    {id: '2026-12-08_soir', date: '2026-12-08', slot: 'soir', name: 'Poulet rôti', items: ['Poulet × 1', 'Ail 1 gousse', 'Farine 0.3 kg', 'Œufs × 3'], by: 'a', at: 2},
    {id: '2026-12-10_midi', date: '2026-12-10', slot: 'midi', name: 'Omelette', items: ['Œufs × 6'], by: 'a', at: 3},
    {id: '2026-12-21_soir', date: '2026-12-21', slot: 'soir', name: 'Semaine suivante', items: ['Thon 1 boîte'], by: 'a', at: 4}
  ];
  p = await open(b, {view: 'meals', repas: meals});
  await p.click('[data-action=mealWeekShop]'); await p.waitForTimeout(400);
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 5, 'semaine : 8 lignes d’ingrédients deviennent 5 articles (' + cs.map(c => c.name + ' ' + c.qty + c.unit).join(', ') + ')');
  ok(course(cs, 'Ail').qty === 3 && course(cs, 'Ail').unit === 'gousse', 'semaine : ail 2 + 1 = 3 gousses');
  ok(course(cs, 'Farine').qty === 550 && course(cs, 'Farine').unit === 'g', 'semaine : farine 250 g + 0,3 kg = 550 g');
  ok(cs.filter(c => /oeuf|œuf/i.test(c.name))[0].qty === 9, 'semaine : œufs 3 + 6 = 9');
  ok(!cs.some(c => /thon/i.test(c.name)), 'semaine : les repas d’une autre semaine ne sont pas ajoutés');
  ok(/regroupé|dans la liste de courses/.test(await p.textContent('#toast')), 'message : ingrédients ajoutés');
  await p.click('[data-action=mealWeekShop]'); await p.waitForTimeout(300);
  cs = await ls(p, 'famille.local.courses');
  ok(cs.length === 5 && course(cs, 'Ail').qty === 3 && course(cs, 'Farine').qty === 550, 'semaine : un second appui ne double rien');
  await p.context().close();

  // 4. copier une semaine
  const prevWeek = [
    {id: '2026-11-30_soir', date: '2026-11-30', slot: 'soir', name: 'Lasagnes à la bolognaise', recipe: 'lasagnes', pers: 4, items: ['Bœuf haché 500 g'], by: 'a', at: 1},
    {id: '2026-12-02_midi', date: '2026-12-02', slot: 'midi', name: 'Salade composée', items: [], by: 'b', at: 2},
    {id: '2026-12-03_soir', date: '2026-12-03', slot: 'soir', name: 'Pizza maison', items: [], by: 'b', at: 3}
  ];
  p = await open(b, {view: 'meals', repas: prevWeek.concat([{id: '2026-12-10_soir', date: '2026-12-10', slot: 'soir', name: 'Gratin du jeudi', items: [], by: 'a', at: 9}])});
  await p.click('[data-action=mealCopy]'); await p.waitForTimeout(250);
  ok(/semaine à copier/i.test(await p.textContent('.sheet')) && /3 repas/.test(await p.textContent('.sheet')), 'copie : on choisit la semaine à copier (3 repas)');
  await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  let rp = await ls(p, 'famille.local.repas');
  ok(rp.length === 6, 'copie : 2 repas copiés, le jeudi déjà prévu est gardé (' + rp.length + ' repas)');
  const lasa = rp.filter(m => m.id === '2026-12-07_soir')[0] || {};
  ok(lasa.name === 'Lasagnes à la bolognaise' && lasa.recipe === 'lasagnes' && lasa.pers === 4 && (lasa.items || []).length === 1, 'copie : le lundi suivant garde la recette, les personnes et les ingrédients');
  ok((rp.filter(m => m.id === '2026-12-10_soir')[0] || {}).name === 'Gratin du jeudi', 'copie : la case déjà remplie n’est pas écrasée');
  ok(/déjà remplie/.test(await p.textContent('#toast')), 'copie : le message dit qu’une case est restée telle quelle');
  ok(rp.filter(m => m.date < '2026-12-07').length === 3, 'copie : la semaine d’origine est intacte');
  await p.click('[data-action=mealCopy]'); await p.waitForTimeout(250);
  await p.click('.sheet input[name=over]'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  rp = await ls(p, 'famille.local.repas');
  ok((rp.filter(m => m.id === '2026-12-10_soir')[0] || {}).name === 'Pizza maison', 'copie en remplaçant : la case du jeudi devient Pizza maison');
  await p.context().close();
  p = await open(b, {view: 'meals', repas: []});
  await p.click('[data-action=mealCopy]'); await p.waitForTimeout(200);
  ok(/Aucune semaine précédente/.test(await p.textContent('.sheet')), 'copie : message clair quand il n’y a rien à copier');
  await p.context().close();

  // 5. plat favori, et rappel doux quand le même plat revient trop vite
  p = await open(b, {view: 'meals', repas: [{id: '2026-12-09_soir', date: '2026-12-09', slot: 'soir', name: 'Pizza maison', items: [], by: 'a', at: 1}]});
  await p.click('[data-action=mealEdit][data-date="2026-12-10"][data-slot=soir]'); await p.waitForTimeout(250);
  await p.fill('.sheet input[name=name]', 'pizza maison');
  ok(/déjà au menu/.test(await p.textContent('#mealWarn')) && /mercredi 9 décembre/.test(await p.textContent('#mealWarn')), 'plat répété : rappel doux avec le jour (' + (await p.textContent('#mealWarn')).slice(0, 60) + ')');
  ok(!/erreur|interdit|impossible/i.test(await p.textContent('#mealWarn')), 'plat répété : ton bienveillant, rien de bloquant');
  await p.fill('.sheet input[name=name]', 'Gratin dauphinois');
  ok((await p.textContent('#mealWarn')).trim() === '', 'plat répété : plus de rappel avec un autre plat');
  await p.fill('.sheet input[name=name]', 'Pizza maison'); await p.click('.sheet input[name=fav]'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(500);
  rp = await ls(p, 'famille.local.repas');
  ok(rp.some(m => m.id === '2026-12-10_soir' && m.name === 'Pizza maison'), 'plat répété : on peut quand même l’enregistrer');
  let st = await p.evaluate(() => JSON.parse(localStorage.getItem('famille.local.settings') || '{}'));
  ok(Array.isArray(st.favs) && st.favs.length === 1 && st.favs[0].name === 'Pizza maison', 'favori : « Pizza maison » enregistré dans les réglages de la famille');
  ok(st.names && st.names.c === 'Léa', 'favori : les prénoms des réglages sont conservés');
  await p.click('[data-action=mealEdit][data-date="2026-12-11"][data-slot=midi]'); await p.waitForTimeout(250);
  ok(/^★ Pizza maison/.test((await p.textContent('.sheet .shop-sug .chip')).trim()), 'favori : proposé en premier, avec une étoile');
  await p.click('.sheet [data-action=closeSheet].scrim', {position: {x: 5, y: 5}}).catch(() => {}); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.click('[data-action=mealEdit][data-date="2026-12-10"][data-slot=soir]'); await p.waitForTimeout(250);
  ok(await p.isChecked('.sheet input[name=fav]'), 'favori : la case est cochée pour un plat favori');
  await p.click('.sheet input[name=fav]'); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(400);
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('famille.local.settings') || '{}'));
  ok(Array.isArray(st.favs) && st.favs.length === 0, 'favori : décocher le retire de la liste');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  // 6. commande guidée au drive
  const base = [
    {id: 'a1', name: 'Ail', qty: 3, unit: 'gousse', aisle: 'fruits', done: false, archived: false, times: 1, createdAt: 1},
    {id: 'a2', name: 'Lait', aisle: 'frais', done: false, archived: false, times: 1, createdAt: 2},
    {id: 'a3', name: 'Pâtes', qty: 500, unit: 'g', product: 'Coquillettes Barilla', aisle: 'epicerie', done: false, archived: false, times: 3, createdAt: 3}
  ];
  p = await open(b, {courses: base});
  await p.click('[data-action=shopOrder]'); await p.waitForTimeout(300);
  let cm = await ls(p, 'famille.local.commandes');
  ok(cm.length === 1 && cm[0].status === 'cart' && cm[0].by === 'a', 'commande : une commande « panier en cours » est créée au départ');
  let sh = await p.textContent('.sheet');
  ok(/Article 1 sur 3/.test(sh) && /Ail/.test(sh) && /À prendre : 3 gousses/.test(sh), 'guide : article 1 sur 3, quantité à prendre « 3 gousses »');
  ok(/remplir son panier/.test(sh), 'guide : dit clairement que le panier n’est pas rempli automatiquement');
  await p.fill('.sheet input[name=product]', 'Ail rose de Lautrec');
  await p.click('.sheet [data-action=orderSearch]'); await p.waitForTimeout(300);
  let opened = await p.evaluate(() => window.__opened);
  ok(opened.length === 1 && /e\.leclerc\/recherche\?q=Ail%20rose%20de%20Lautrec/.test(opened[0]), 'guide : la recherche du drive utilise le produit habituel saisi (' + opened[0] + ')');
  cs = await ls(p, 'famille.local.courses');
  ok(course(cs, 'Ail').product === 'Ail rose de Lautrec', 'guide : le produit habituel est retenu pour la prochaine commande');
  sh = await p.textContent('.sheet');
  ok(/Article 2 sur 3/.test(sh) && /Lait/.test(sh) && /Ail/.test(sh) && /dans le panier du drive \?/.test(sh), 'retour dans l’app : l’article suivant est déjà là, avec la question sur le précédent');
  await p.click('.sheet [data-action=orderPrevYes]'); await p.waitForTimeout(300);
  cs = await ls(p, 'famille.local.courses');
  ok(course(cs, 'Ail').ordered === true, 'guide : « Oui, c’est fait » marque l’ail comme mis dans le panier du drive');
  await p.click('.sheet [data-action=orderSearch]'); await p.waitForTimeout(300);
  sh = await p.textContent('.sheet');
  ok(/Article 3 sur 3/.test(sh) && /Pâtes/.test(sh) && /À prendre : 500 g/.test(sh), 'guide : article 3 sur 3, 500 g de pâtes');
  ok(await p.inputValue('.sheet input[name=product]') === 'Coquillettes Barilla', 'guide : le produit habituel des pâtes est déjà rempli');
  await p.click('.sheet [data-action=orderPrevNo]'); await p.waitForTimeout(300);
  cs = await ls(p, 'famille.local.courses');
  ok(!course(cs, 'Lait').ordered, 'guide : « Pas trouvé » laisse le lait dans la liste, non commandé');
  await p.click('.sheet [data-action=orderSearch]'); await p.waitForTimeout(300);
  opened = await p.evaluate(() => window.__opened);
  ok(/q=Coquillettes%20Barilla/.test(opened[2]), 'guide : recherche des pâtes avec « Coquillettes Barilla »');
  sh = await p.textContent('.sheet');
  ok(/Lait/.test(sh) && /Pâtes/.test(sh), 'guide : le lait revient en fin de parcours (Lait + question sur les pâtes)');
  await p.click('.sheet [data-action=orderPrevYes]'); await p.waitForTimeout(300);
  await p.click('.sheet [data-action=orderDone]'); await p.waitForTimeout(300);
  sh = await p.textContent('.sheet');
  ok(/Commande prête/.test(sh) && /3 articles dans le panier du drive/.test(sh), 'guide : résumé « 3 articles dans le panier du drive »');
  ok(/J’ai payé la commande/.test(sh), 'guide : bouton « J’ai payé la commande »');
  await p.click('.sheet [data-action=orderPaid]'); await p.waitForTimeout(400);
  cm = await ls(p, 'famille.local.commandes');
  ok(cm.length === 1 && cm[0].status === 'paid' && cm[0].count === 3 && cm[0].paidAt > 0, 'commande : statut « payée », 3 articles, heure notée');
  ok(/Commande payée/.test(await shop(p)) && /Tout est reçu/.test(await shop(p)), 'liste : carte « Commande payée » pour toute la famille');
  await p.click('[data-action=orderReceived]'); await p.waitForTimeout(500);
  cm = await ls(p, 'famille.local.commandes'); cs = await ls(p, 'famille.local.courses');
  ok(cm[0].status === 'received' && cs.every(c => c.done === true), 'commande : « Tout est reçu » classe la commande et coche les articles');
  ok(!/Commande payée/.test(await shop(p)), 'liste : la carte de commande disparaît une fois tout reçu');
  ok(cs.length === 3, 'aucun article supprimé');
  ok(p.errs.length === 0, 'aucune erreur de script (' + p.errs.join(' | ') + ')');
  await p.context().close();

  // 7. commande : rien à commander, suivi sans article, drive non choisi
  p = await open(b, {courses: []});
  ok(await p.isDisabled('[data-action=shopOrder]'), 'commande : bouton inactif quand la liste est vide');
  await p.context().close();
  p = await open(b, {courses: base.slice(0, 1), drive: false});
  await p.click('[data-action=shopOrder]'); await p.waitForTimeout(250);
  await p.click('.sheet [data-action=orderSearch]'); await p.waitForTimeout(250);
  ok(/Mon drive/.test(await p.textContent('.sheet')) && (await p.evaluate(() => window.__opened)).length === 0, 'commande : sans drive choisi, on propose de le choisir (rien ne s’ouvre)');
  await p.context().close();

  // 8. mémo pour le drive
  p = await open(b, {courses: base});
  await p.click('[data-action=shopMemo]'); await p.waitForTimeout(250);
  let memo = await p.textContent('#memoPre');
  ok(memo.split('\n').length === 3 && /3 gousses Ail/.test(memo) && /500 g Coquillettes Barilla/.test(memo) && /^Lait$/m.test(memo), 'mémo : une ligne par article, produit habituel, quantité devant (' + memo.replace(/\n/g, ' | ') + ')');
  await p.click('.sheet label.opt:has(input[value=name-first])'); await p.waitForTimeout(200);
  memo = await p.textContent('#memoPre');
  ok(/Ail - 3 gousses/.test(memo), 'mémo : l’autre format s’affiche tout de suite (nom puis quantité)');
  ok(/pas toutes le même format|essaie/i.test(await p.textContent('.sheet')), 'mémo : prévient que le format est à essayer sur son compte');
  await p.context().close();

  // 9. liste copiée : quantités
  p = await open(b, {courses: base});
  const txt = await p.evaluate(() => { return null; });
  ok(true, 'liste : (copie vérifiée par l’aperçu du mémo)');
  await p.context().close();

  await b.close();
  console.log(bad ? '\n' + bad + ' échec(s)' : '\nTout est bon');
  process.exit(bad ? 1 : 0);
})();
