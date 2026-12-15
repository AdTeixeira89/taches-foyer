// Tests des fonctions pures des courses : lecture d'un ingrédient, normalisation, regroupement intelligent, repas répété, copie d'une semaine.
// Le bloc « SHOP:BEGIN … SHOP:END » de index.html est extrait et exécuté tel quel.
// Lancer : node tests/shop.unit.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = src.match(/\/\* SHOP:BEGIN \*\/([\s\S]*?)\/\* SHOP:END \*\//);
let bad = 0;
const ok = (c, msg) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + msg); };
if (!m) { console.log('KO  bloc SHOP:BEGIN … SHOP:END introuvable'); process.exit(1); }
const S = new Function(m[1] + '; return {plain, parseIngredient, ingKey, mergeQty, combineItems, qtyText, itemText, repeatNear, weekShift, copyPlan, memoLines, usualSearch, courseInfo};')();
const eq = (a, b, msg) => { let good = true; try { assert.deepStrictEqual(a, b); } catch (e) { good = false; } ok(good, msg + (good ? '' : '  → ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b))); };

// 1. lecture d'un ingrédient (quantité devant, derrière, unités variées)
eq(S.parseIngredient('2 gousses d’ail'), {name: 'Ail', qty: 2, unit: 'gousse'}, 'parse : « 2 gousses d’ail »');
eq(S.parseIngredient('Ail 2 gousses'), {name: 'Ail', qty: 2, unit: 'gousse'}, 'parse : « Ail 2 gousses » (forme des recettes)');
eq(S.parseIngredient('500 g de farine'), {name: 'Farine', qty: 500, unit: 'g'}, 'parse : « 500 g de farine »');
eq(S.parseIngredient('500g farine'), {name: 'Farine', qty: 500, unit: 'g'}, 'parse : « 500g farine » (sans espace)');
eq(S.parseIngredient('Farine 1½ kg'), {name: 'Farine', qty: 1500, unit: 'g'}, 'parse : kilos convertis en grammes (1½ kg)');
eq(S.parseIngredient('Lait 50 cl'), {name: 'Lait', qty: 500, unit: 'ml'}, 'parse : centilitres convertis en ml');
eq(S.parseIngredient('1 L de lait'), {name: 'Lait', qty: 1000, unit: 'ml'}, 'parse : litre converti en ml');
eq(S.parseIngredient('Carottes × 2'), {name: 'Carottes', qty: 2, unit: ''}, 'parse : « Carottes × 2 »');
eq(S.parseIngredient('3 pommes'), {name: 'Pommes', qty: 3, unit: ''}, 'parse : « 3 pommes »');
eq(S.parseIngredient('½ citron'), {name: 'Citron', qty: 0.5, unit: ''}, 'parse : demi-citron');
eq(S.parseIngredient('Sauce soja 3 càs'), {name: 'Sauce soja', qty: 3, unit: 'càs'}, 'parse : cuillères à soupe');
eq(S.parseIngredient('Lait'), {name: 'Lait', qty: 0, unit: ''}, 'parse : sans quantité');
eq(S.parseIngredient('  huile d’olive  '), {name: 'Huile d’olive', qty: 0, unit: ''}, 'parse : espaces et majuscule');
eq(S.parseIngredient('Yaourt nature 1 pot'), {name: 'Yaourt nature', qty: 1, unit: 'pot'}, 'parse : pot');
eq(S.parseIngredient('0 g de rien').qty, 0, 'parse : quantité nulle = pas de quantité');

// 2. clé de regroupement : « le même produit »
eq(S.ingKey('Ail') === S.ingKey('ail') && S.ingKey('Ail') === S.ingKey('l’ail'), true, 'clé : Ail = ail = l’ail');
eq(S.ingKey('Œufs') === S.ingKey('oeuf'), true, 'clé : Œufs = oeuf (pluriel, ligature)');
eq(S.ingKey('Carottes') === S.ingKey('carotte'), true, 'clé : carottes = carotte');
eq(S.ingKey('Pâtes') === S.ingKey('pates'), true, 'clé : accents ignorés');
eq(S.ingKey('Pois chiches') === S.ingKey('Pois chiche'), true, 'clé : pois chiches = pois chiche');
eq(S.ingKey('Lait') !== S.ingKey('Lait de coco'), true, 'clé : lait ≠ lait de coco');

// 3. quantités compatibles / incompatibles
eq(S.mergeQty({qty: 2, unit: 'gousse'}, {qty: 1, unit: 'gousse'}), {qty: 3, unit: 'gousse'}, 'fusion : 2 + 1 gousses = 3');
eq(S.mergeQty({qty: 200, unit: 'g'}, {qty: 300, unit: 'g'}), {qty: 500, unit: 'g'}, 'fusion : 200 g + 300 g = 500 g');
eq(S.mergeQty({qty: 2, unit: 'gousse'}, {qty: 1, unit: 'tête'}), null, 'fusion : gousses + tête = incompatible');
eq(S.mergeQty({qty: 100, unit: 'g'}, {qty: 1, unit: ''}), null, 'fusion : grammes + pièce = incompatible');
eq(S.mergeQty({qty: 0, unit: ''}, {qty: 2, unit: ''}), {qty: 2, unit: ''}, 'fusion : sans quantité + 2 = 2');
eq(S.mergeQty({qty: 2, unit: ''}, {qty: 0, unit: ''}), {qty: 2, unit: ''}, 'fusion : 2 + sans quantité = 2');

// 4. regroupement de plusieurs recettes (la même semaine)
const week = ['Ail 2 gousses', 'Farine 250 g', 'Œufs × 3', 'Carottes × 2', '1 gousse d’ail', 'farine 0,3 kg'.replace(',', '.'), '2 oeufs', 'Lait 50 cl', 'Lait 500 ml', 'Huile d’olive', 'Tomates × 4'];
const comb = S.combineItems(week.map(S.parseIngredient));
const by = n => comb.filter(c => S.ingKey(c.name) === S.ingKey(n));
eq(by('ail').length === 1 && by('ail')[0].qty === 3 && by('ail')[0].unit === 'gousse', true, 'semaine : ail 2 + 1 gousses = 3 gousses (une seule ligne)');
eq(by('farine').length === 1 && by('farine')[0].qty === 550, true, 'semaine : farine 250 g + 0,3 kg = 550 g');
eq(by('oeufs').length === 1 && by('oeufs')[0].qty === 5, true, 'semaine : œufs 3 + 2 = 5');
eq(by('lait').length === 1 && by('lait')[0].qty === 1000, true, 'semaine : lait 50 cl + 500 ml = 1 L');
eq(comb.length, 7, 'semaine : 11 lignes deviennent 7 articles (' + comb.map(c => c.name).join(', ') + ')');
const mixed = S.combineItems(['Carottes × 2', 'Carottes 1 kg'].map(S.parseIngredient));
eq(mixed.length, 2, 'semaine : carottes en pièces et en kilos restent deux lignes (pas d’addition absurde)');
const noq = S.combineItems(['Ail', '2 gousses d’ail'].map(S.parseIngredient));
eq(noq.length === 1 && noq[0].qty === 2, true, 'semaine : « Ail » sans quantité + « 2 gousses » = 2 gousses');

// 5. affichage des quantités
eq(S.qtyText(500, 'g'), '500 g', 'affichage : 500 g');
eq(S.qtyText(1500, 'g'), '1½ kg', 'affichage : 1500 g → 1½ kg');
eq(S.qtyText(1000, 'ml'), '1 L', 'affichage : 1000 ml → 1 L');
eq(S.qtyText(250, 'ml'), '250 ml', 'affichage : 250 ml');
eq(S.qtyText(3, 'gousse'), '3 gousses', 'affichage : 3 gousses');
eq(S.qtyText(1, 'gousse'), '1 gousse', 'affichage : 1 gousse');
eq(S.qtyText(2, ''), '2', 'affichage : 2 pièces');
eq(S.qtyText(0.5, ''), '½', 'affichage : ½');
eq(S.qtyText(0, 'g'), '', 'affichage : pas de quantité');
eq(S.itemText({name: 'Ail', qty: 3, unit: 'gousse'}), 'Ail 3 gousses', 'ligne : « Ail 3 gousses » (relue à l’identique par la lecture)');
eq(S.parseIngredient(S.itemText({name: 'Farine', qty: 1500, unit: 'g'})), {name: 'Farine', qty: 1500, unit: 'g'}, 'aller-retour : Farine 1½ kg relu = 1500 g');
eq(S.itemText({name: 'Pâtes', qty: 0, unit: ''}), 'Pâtes', 'ligne : sans quantité');

// 6. plat répété (avertissement doux)
const repas = [
  {id: '2026-12-07_soir', date: '2026-12-07', slot: 'soir', name: 'Lasagnes à la bolognaise', recipe: 'lasagnes'},
  {id: '2026-12-08_midi', date: '2026-12-08', slot: 'midi', name: 'Pâtes au beurre'},
  {id: '2026-12-20_soir', date: '2026-12-20', slot: 'soir', name: 'Pizza maison'}
];
eq((S.repeatNear(repas, 'lasagnes à la bolognaise', '', '2026-12-09', 'soir') || {}).date, '2026-12-07', 'répété : même plat deux jours plus tôt, nom écrit autrement');
eq((S.repeatNear(repas, 'Autre nom', 'lasagnes', '2026-12-09', 'soir') || {}).date, '2026-12-07', 'répété : même recette détectée par son identifiant');
eq(S.repeatNear(repas, 'Lasagnes à la bolognaise', '', '2026-12-14', 'soir'), null, 'répété : sept jours plus tard, pas d’avertissement');
eq(S.repeatNear(repas, 'Pâtes au beurre', '', '2026-12-08', 'midi'), null, 'répété : on ne s’avertit pas soi-même (même créneau)');
eq((S.repeatNear(repas, 'pates au beurre', '', '2026-12-08', 'soir') || {}).slot, 'midi', 'répété : le même jour, un autre moment');
eq(S.repeatNear(repas, '', '', '2026-12-09', 'soir'), null, 'répété : nom vide, rien');

// 7. copie d'une semaine : décalage et protection de l'existant
eq(S.weekShift('2026-12-07', 7), '2026-12-14', 'semaine : +7 jours');
eq(S.weekShift('2026-12-30', 7), '2027-01-06', 'semaine : changement d’année');
const src2 = [
  {id: '2026-12-07_soir', date: '2026-12-07', slot: 'soir', name: 'Lasagnes', recipe: 'lasagnes', pers: 4, items: ['Boeuf 500 g'], by: 'a', at: 1},
  {id: '2026-12-09_midi', date: '2026-12-09', slot: 'midi', name: 'Salade', items: [], by: 'b', at: 2}
];
const dst = [{id: '2026-12-14_soir', date: '2026-12-14', slot: 'soir', name: 'Pizza maison'}];
let plan = S.copyPlan(src2, dst, '2026-12-07', '2026-12-14', false);
eq(plan.add.length, 1, 'copie : un seul repas copié, l’existant est gardé');
eq(plan.skipped, 1, 'copie : un repas ignoré car la case est déjà prise');
eq(plan.add[0].date === '2026-12-16' && plan.add[0].slot === 'midi' && plan.add[0].name === 'Salade', true, 'copie : la salade du mercredi devient celle du mercredi suivant');
plan = S.copyPlan(src2, dst, '2026-12-07', '2026-12-14', true);
eq([plan.add.length, plan.skipped], [2, 0], 'copie : en remplaçant, tout est copié (2 repas)');
eq(plan.add.filter(x => x.date === '2026-12-14')[0].recipe, 'lasagnes', 'copie : la recette et le nombre de personnes suivent');
eq(S.copyPlan([], dst, '2026-12-07', '2026-12-14', false).add.length, 0, 'copie : semaine source vide, rien à copier');

// 8. mémo pour le drive (format à tester sur un vrai compte)
const memo = S.memoLines([{name: 'Ail', qty: 3, unit: 'gousse', aisle: 'fruits'}, {name: 'Farine', qty: 550, unit: 'g', aisle: 'epicerie', product: 'Farine de blé T55 1 kg'}, {name: 'Lait', qty: 0, unit: '', aisle: 'frais'}], 'qty-first');
eq(memo, ['3 gousses Ail', '550 g Farine de blé T55 1 kg', 'Lait'], 'mémo : quantité devant, produit habituel à la place du nom, article sans quantité tout simple');
eq(S.memoLines([{name: 'Ail', qty: 3, unit: 'gousse'}], 'name-first')[0], 'Ail - 3 gousses', 'mémo : nom puis quantité');
eq(S.memoLines([{name: 'Ail', qty: 3, unit: 'gousse'}], 'qty-first')[0], '3 gousses Ail', 'mémo : quantité devant');
eq(S.usualSearch({name: 'Pâtes', product: 'Coquillettes Barilla 500 g'}), 'Coquillettes Barilla 500 g', 'produit habituel : sert pour la recherche');
eq(S.usualSearch({name: 'Pâtes'}), 'Pâtes', 'produit habituel : sinon le nom de l’article');

eq(S.courseInfo({name: 'Ail 2 gousses'}), {name: 'Ail', qty: 2, unit: 'gousse', product: ''}, 'ancien article « Ail 2 gousses » relu');
eq(S.courseInfo({name: 'Pâtes', qty: 500, unit: 'g', product: 'Coquillettes'}), {name: 'Pâtes', qty: 500, unit: 'g', product: 'Coquillettes'}, 'article avec quantité et produit habituel');
console.log(bad ? '\n' + bad + ' échec(s)' : '\nTout est bon');
process.exit(bad ? 1 : 0);
