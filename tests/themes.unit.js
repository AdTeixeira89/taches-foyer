// Contraste AA (4,5:1) de chaque palette, en jour et en nuit, texte secondaire compris. Le bloc « PALETTE:BEGIN … PALETTE:END » d'index.html est extrait tel quel.
// Lancer : node tests/themes.unit.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = src.match(/\/\* PALETTE:BEGIN \*\/([\s\S]*?)\/\* PALETTE:END \*\//);
let bad = 0;
const ok = (c, msg) => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + msg); };
if (!m) { console.log('KO  bloc PALETTE introuvable'); process.exit(1); }
const P = new Function(m[1] + '; return {PALETTES, PALETTE_KEYS, contrastOf, paletteCss};')();
ok(JSON.stringify(P.PALETTE_KEYS) === JSON.stringify(['violet', 'soleil', 'foret', 'ocean']), 'quatre apparences : l’ancienne (violet) et les trois nouvelles');
ok(['Soleil Corail', 'Forêt Menthe', 'Océan Bonbon'].every((n, i) => P.PALETTES[Object.keys(P.PALETTES)[i]].name === n), 'noms : Soleil Corail, Forêt Menthe, Océan Bonbon');
const MIN = 4.5;
Object.keys(P.PALETTES).forEach(k => ['light', 'dark'].forEach(mode => {
  const t = P.PALETTES[k][mode], c = (a, b) => P.contrastOf(a, b), name = P.PALETTES[k].name + ' (' + (mode === 'light' ? 'jour' : 'nuit') + ')';
  const pairs = [
    ['texte / fond', t.ink, t.bg], ['texte / carte', t.ink, t.surface], ['texte / teinte', t.ink, t.tint],
    ['texte secondaire / fond', t.muted, t.bg], ['texte secondaire / carte', t.muted, t.surface], ['texte secondaire / teinte', t.muted, t.tint],
    ['couleur principale (liens, onglet actif) / fond', t.primary, t.bg], ['couleur principale / carte', t.primary, t.surface], ['couleur principale / teinte', t.primary, t.tint],
    ['texte sur bouton principal', t.onPrimary, t.primary],
    ['blanc sur le dégradé (début)', '#ffffff', t.g1], ['blanc sur le dégradé (fin)', '#ffffff', t.g2],
    ['retard / fond', t.late, t.bg], ['retard / carte', t.late, t.surface]
  ];
  const fails = pairs.filter(p => c(p[1], p[2]) < MIN).map(p => p[0] + ' ' + c(p[1], p[2]).toFixed(2));
  ok(fails.length === 0, name + ' : ' + pairs.length + ' couples de couleurs au moins 4,5:1' + (fails.length ? ' → ' + fails.join(' ; ') : '') + ' (le plus bas : ' + Math.min.apply(null, pairs.map(p => c(p[1], p[2]))).toFixed(2) + ')');
}));
// les couleurs de sens (points, jokers, ticket, retard, champion) ne sont pas dans les palettes : elles ne changent pas
const css = P.paletteCss();
ok(!/--gold|--c-a|--c-b|--c-c|--done/.test(css), 'les couleurs de sens (or des points, couleurs des personnes) ne sont jamais redéfinies par une palette');
ok(/:root\[data-palette="soleil"\]\{/.test(css) && /\[data-theme="dark"\]\{/.test(css) && /prefers-color-scheme: dark/.test(css), 'CSS produit : jour, nuit choisie et nuit automatique pour chaque palette');
ok((css.match(/data-palette=/g) || []).length === 9, 'CSS produit : 3 règles par palette');
console.log(bad ? '\n' + bad + ' échec(s)' : '\nTout est bon');
process.exit(bad ? 1 : 0);
