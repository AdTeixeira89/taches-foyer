// Lancer : npx firebase-tools emulators:exec --only firestore --project demo-family "node tests/schema.rules.test.js"
// Règles Firestore : validation de schéma (types, champs autorisés, bornes) et appareils de notification
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, deleteDoc } = require('firebase/firestore');
const fs = require('fs'), path = require('path');
let ok = 0, ko = 0;
const t = async (nom, fn) => { try { await fn(); ok++; console.log('OK  ' + nom); } catch (e) { ko++; console.log('KO  ' + nom + ' : ' + (e.message || e).toString().slice(0, 200)); } };
(async () => {
  const rules = path.join(__dirname, '..', 'firestore.rules');
  const env = await initializeTestEnvironment({ projectId: 'demo-family', firestore: { rules: fs.readFileSync(rules, 'utf8'), host: '127.0.0.1', port: 8080 } });
  const db = env.authenticatedContext('u1').firestore(), db2 = env.authenticatedContext('u2').firestore();
  const C = 'ABCD2345EFGH';
  const D = (d, col, id) => doc(d, 'foyers', C, col, id);
  const good = (nom, col, id, data) => t(nom + ' : accepté', () => assertSucceeds(setDoc(D(db, col, id), data)));
  const bad = (nom, col, id, data) => t(nom + ' : refusé', () => assertFails(setDoc(D(db, col, id), data)));
  const now = Date.now();

  // ----- tâches
  const task = { title: 'Linge', status: 'todo', due: '2026-12-20', pts: 3, createdAt: now, by: 'a', owner: 'c' };
  await good('tâche normale', 'tasks', 'k1', task);
  await good('tâche sans date limite, plusieurs responsables, rappel, à prendre', 'tasks', 'k2', Object.assign({}, task, { due: '', owners: ['a', 'm1x'], remindAt: now + 3600e3, tookFromPool: true, owner: 'a' }));
  await good('tâche terminée (doneAt, doneBy)', 'tasks', 'k3', Object.assign({}, task, { status: 'done', doneAt: now, doneBy: 'c' }));
  await good('tâche masquée (ancien champ hidden)', 'tasks', 'k4', Object.assign({}, task, { hidden: true }));
  await bad('points arbitraires (50)', 'tasks', 'b1', Object.assign({}, task, { pts: 50 }));
  await bad('points 4', 'tasks', 'b2', Object.assign({}, task, { pts: 4 }));
  await bad('points négatifs', 'tasks', 'b3', Object.assign({}, task, { pts: -1 }));
  await bad('points en texte', 'tasks', 'b4', Object.assign({}, task, { pts: '5' }));
  await bad('titre vide', 'tasks', 'b5', Object.assign({}, task, { title: '' }));
  await bad('titre de 5000 caractères', 'tasks', 'b6', Object.assign({}, task, { title: 'x'.repeat(5000) }));
  await bad('statut inconnu', 'tasks', 'b7', Object.assign({}, task, { status: 'fini' }));
  await bad('date limite invalide', 'tasks', 'b8', Object.assign({}, task, { due: '20 décembre' }));
  await bad('champ inconnu', 'tasks', 'b9', Object.assign({}, task, { cadeau: 'x' }));
  await bad('responsable inconnu (profil invalide)', 'tasks', 'b10', Object.assign({}, task, { owner: '<script>' }));
  await bad('trop de responsables (9)', 'tasks', 'b11', Object.assign({}, task, { owners: ['a', 'b', 'c', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06'] }));
  await bad('rappel non numérique', 'tasks', 'b12', Object.assign({}, task, { remindAt: 'demain' }));
  await t('modification invalide d\'une tâche existante : refusée', () => assertFails(updateDoc(D(db, 'tasks', 'k1'), { pts: 99 })));
  await t('modification valide : acceptée', () => assertSucceeds(updateDoc(D(db, 'tasks', 'k1'), { status: 'doing' })));
  await t('suppression d\'une tâche : acceptée', () => assertSucceeds(deleteDoc(D(db, 'tasks', 'k4'))));

  // ----- événements
  const ev = { title: 'Dentiste', date: '2026-12-21', time: '14:30', who: 'all', by: 'a' };
  await good('événement', 'events', 'e1', ev);
  await good('événement sans heure, pour un membre', 'events', 'e2', Object.assign({}, ev, { time: '', who: 'm1x' }));
  await bad('événement : date invalide', 'events', 'e3', Object.assign({}, ev, { date: '2026-13-45x' }));
  await bad('événement : heure invalide', 'events', 'e4', Object.assign({}, ev, { time: '25h' }));
  await bad('événement : titre trop long', 'events', 'e5', Object.assign({}, ev, { title: 'x'.repeat(141) }));
  await bad('événement : champ inconnu', 'events', 'e6', Object.assign({}, ev, { lien: 'http://x' }));

  await good('série d\'événements (sport chaque semaine, lieu, qui emmène)', 'events', 'e7', Object.assign({}, ev, { place: 'Stade', note: 'Gourde', takes: 'a', brings: 'b', rec: { freq: 'weekly', until: '2027-01-09' }, recurring: true, skip: ['2026-12-26'], over: { '2026-12-19': { time: '16:00', place: 'Salle' } } }));
  await good('série sans date de fin', 'events', 'e8', Object.assign({}, ev, { rec: { freq: 'monthly' }, recurring: true }));
  await bad('série : fréquence inconnue', 'events', 'e9', Object.assign({}, ev, { rec: { freq: 'daily' }, recurring: true }));
  await bad('série : date de fin invalide', 'events', 'e10', Object.assign({}, ev, { rec: { freq: 'weekly', until: 'jamais' }, recurring: true }));
  await bad('événement : lieu trop long', 'events', 'e11', Object.assign({}, ev, { place: 'x'.repeat(81) }));
  await bad('événement : qui emmène invalide', 'events', 'e12', Object.assign({}, ev, { takes: 'tout le monde' }));
  await bad('série : 150 exceptions', 'events', 'e13', Object.assign({}, ev, { rec: { freq: 'weekly' }, recurring: true, skip: Array.from({ length: 150 }, (_, i) => '2027-01-01') }));

  // ----- courses
  const co = { name: 'Lait', aisle: 'frais', done: false, archived: false, times: 1, createdAt: now, by: 'a' };
  await good('article de courses', 'courses', 'c1', co);
  await good('article commandé', 'courses', 'c2', Object.assign({}, co, { ordered: true, orderedAt: now, done: true, doneAt: now, doneBy: 'b' }));
  await bad('article : quantité énorme', 'courses', 'c3', Object.assign({}, co, { times: 1e9 }));
  await bad('article : nom trop long', 'courses', 'c4', Object.assign({}, co, { name: 'x'.repeat(101) }));
  await bad('article : champ inconnu', 'courses', 'c5', Object.assign({}, co, { prix: 3 }));
  await good('article avec quantité, unité et produit habituel', 'courses', 'c6', Object.assign({}, co, { qty: 500, unit: 'g', product: 'Coquillettes Barilla 500 g' }));
  await good('article sans quantité (qty 0, unité vide)', 'courses', 'c7', Object.assign({}, co, { qty: 0, unit: '', product: '' }));
  await bad('article : quantité négative', 'courses', 'c8', Object.assign({}, co, { qty: -3 }));
  await bad('article : quantité énorme', 'courses', 'c9', Object.assign({}, co, { qty: 1e9 }));
  await bad('article : quantité en texte', 'courses', 'c10', Object.assign({}, co, { qty: '3 kg' }));
  await bad('article : produit habituel de 5000 caractères', 'courses', 'c11', Object.assign({}, co, { product: 'x'.repeat(5000) }));
  await bad('article : unité de 50 caractères', 'courses', 'c12', Object.assign({}, co, { unit: 'x'.repeat(50) }));

  // ----- photos des membres
  const jpg = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  await good('photo d\'un membre', 'photos', 'c', { img: jpg, at: now });
  await good('photo d\'un membre supplémentaire', 'photos', 'm1x', { img: jpg });
  await bad('photo : identifiant qui n\'est pas un profil', 'photos', 'n-importe-qui', { img: jpg });
  await bad('photo : trop lourde (30 000 caractères)', 'photos', 'a', { img: 'data:image/jpeg;base64,' + 'A'.repeat(30000) });
  await bad('photo : pas une image JPEG (script)', 'photos', 'a', { img: 'data:text/html;base64,PHNjcmlwdD4=' });
  await bad('photo : champ inconnu', 'photos', 'a', { img: jpg, nom: 'Léa' });
  await bad('photo : sans image', 'photos', 'a', { at: now });

  // ----- commandes au drive (suivi : panier en cours, payée, reçue)
  const cmd = { status: 'cart', startedAt: now, by: 'a', drive: 'E.Leclerc', count: 0 };
  await good('commande : panier en cours', 'commandes', 'o1', cmd);
  await good('commande payée', 'commandes', 'o2', Object.assign({}, cmd, { status: 'paid', paidAt: now, count: 14 }));
  await good('commande reçue', 'commandes', 'o3', Object.assign({}, cmd, { status: 'received', receivedAt: now }));
  await bad('commande : statut inconnu', 'commandes', 'o4', Object.assign({}, cmd, { status: 'livree' }));
  await bad('commande : sans statut', 'commandes', 'o5', { startedAt: now });
  await bad('commande : 5000 articles', 'commandes', 'o6', Object.assign({}, cmd, { count: 5000 }));
  await bad('commande : champ inconnu (numéro de carte)', 'commandes', 'o7', Object.assign({}, cmd, { carte: '4970' }));
  await bad('commande : profil inconnu', 'commandes', 'o8', Object.assign({}, cmd, { by: 'zzz' }));

  // ----- repas
  const me = { date: '2026-12-21', slot: 'midi', name: 'Omelette', items: ['œufs', 'beurre'], by: 'a', at: now };
  await good('repas', 'repas', '2026-12-21_midi', me);
  await good('repas avec recette et personnes', 'repas', '2026-12-21_soir', Object.assign({}, me, { slot: 'soir', recipe: 'omelette', pers: 4 }));
  await good('repas dont les ingrédients ont été envoyés aux courses (shopAt)', 'repas', '2026-12-24_midi', Object.assign({}, me, { date: '2026-12-24', shopAt: now }));
  await bad('repas : shopAt en texte', 'repas', '2026-12-25_midi', Object.assign({}, me, { date: '2026-12-25', shopAt: 'hier' }));
  await bad('repas : identifiant qui ne correspond pas à date_créneau', 'repas', 'n-importe-quoi', me);
  await bad('repas : créneau inconnu', 'repas', '2026-12-21_nuit', Object.assign({}, me, { slot: 'nuit' }));
  await bad('repas : 500 ingrédients', 'repas', '2026-12-22_midi', Object.assign({}, me, { date: '2026-12-22', items: Array.from({ length: 500 }, (_, i) => 'x' + i) }));
  await bad('repas : nombre de personnes absurde', 'repas', '2026-12-23_midi', Object.assign({}, me, { date: '2026-12-23', pers: 5000 }));

  // ----- jokers, roulette, pactes, semaines, missions
  await good('joker : échange', 'jokers', 'j1', { kind: 'swap', who: 'a', to: 'b', taskId: 'k1', taskTitle: 'Linge', status: 'pending', week: '2026-12-14', at: now });
  await good('joker : coup de main accepté', 'jokers', 'j2', { kind: 'help', who: 'a', helper: 'b', want: '', taskId: 'k1', taskTitle: 'Linge', status: 'accepted', week: '2026-12-14', at: now });
  await good('joker : choix du jour', 'jokers', 'j3', { kind: 'choice', who: 'c', what: 'film', text: 'Un film', status: 'active', week: '2026-12-14', at: now });
  await bad('joker : type inconnu', 'jokers', 'j4', { kind: 'triche', who: 'a', status: 'active', week: '2026-12-14', at: now });
  await bad('joker : texte énorme', 'jokers', 'j5', { kind: 'choice', who: 'c', what: 'film', text: 'x'.repeat(500), status: 'active', week: '2026-12-14', at: now });
  await good('roulette : un tour', 'spins', 's1', { who: 'c', week: '2026-12-14', prize: 'movie', label: 'Choisir le film', at: now, used: false });
  await bad('roulette : champ inconnu', 'spins', 's2', { who: 'c', week: '2026-12-14', prize: 'movie', label: 'x', at: now, used: false, bonus: 100 });
  await good('pacte', 'pacts', '2026-12-14', { reward: 'Soirée pizza', kind: 'champion', done: false, setAt: now });
  await bad('pacte : récompense trop longue', 'pacts', '2026-12-21', { reward: 'x'.repeat(61), kind: 'champion', done: false, setAt: now });
  await good('semaine terminée', 'weeks', '2026-12-07', { week: '2026-12-07', totals: { a: 4, b: 2, c: 7 }, champions: ['c'], max: 7, count: 5, goal: 20, closedAt: now });
  await bad('semaine : champion invalide', 'weeks', '2026-11-30', { week: '2026-11-30', totals: {}, champions: 'moi', max: 7, count: 5, goal: 20, closedAt: now });
  await good('mission du jour', 'missions', '2026-12-15', { done: { a: 2 } });
  await bad('mission : mauvais type', 'missions', '2026-12-16', { done: 'oui' });

  // ----- réglages du foyer et codes
  const fam = { names: { a: 'Papa', b: 'Maman', c: 'Enfant 1' }, daughterOn: true, goal: 20, collReward: 'Soirée pizza', avatars: { a: 'fox', b: 'owl', c: 'rabbit' }, members: [{ id: 'm1x', name: 'Enfant 2', avatar: 'bear', on: true }], validation: { on: true, parents: ['a', 'b'], hours: 24 } };
  await good('réglages du foyer', 'settings', 'family', fam);
  await good('anciens réglages (sans membres ni validation)', 'settings', 'family', { names: { a: 'P', b: 'M', c: 'E' }, daughterOn: true, goal: 20, collReward: 'x', avatars: {}, members: [] });
  await bad('réglages : objectif de 5000', 'settings', 'family', Object.assign({}, fam, { goal: 5000 }));
  await bad('réglages : 6 membres supplémentaires', 'settings', 'family', Object.assign({}, fam, { members: Array.from({ length: 6 }, (_, i) => ({ id: 'm' + i + 'xx', name: 'x', avatar: 'cat', on: true })) }));
  await bad('réglages : champ inconnu', 'settings', 'family', Object.assign({}, fam, { admin: true }));
  await good('réglages avec plats favoris', 'settings', 'family', Object.assign({}, fam, { favs: [{ name: 'Lasagnes', items: ['Boeuf 500 g'], recipe: 'lasagnes' }] }));
  await good('réglages avec couleurs d\'avatars et animation', 'settings', 'family', Object.assign({}, fam, { avcol: { a: 3, b: 7 }, avAnim: false }));
  await bad('réglages : avAnim en texte', 'settings', 'family', Object.assign({}, fam, { avAnim: 'oui' }));
  await bad('réglages : 9 couleurs d\'avatars', 'settings', 'family', Object.assign({}, fam, { avcol: Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['k' + i, 1])) }));
  await bad('réglages : 21 plats favoris', 'settings', 'family', Object.assign({}, fam, { favs: Array.from({ length: 21 }, (_, i) => ({ name: 'p' + i, items: [] })) }));
  await bad('réglages : document inconnu', 'settings', 'autre', { a: 1 });
  await good('codes personnels (création du foyer)', 'settings', 'codes', { admin: 'a', codes: { a: 'ABC234', b: 'DEF567', c: 'GHJ789' } });
  await bad('codes : champ inconnu', 'settings', 'codes', { admin: 'a', codes: {}, autre: 1 });

  // ----- idées conservées (plus affichées) : bornées mais libres
  await good('idée (ancienne collection conservée)', 'ideas', 'i1', { text: 'Un chien', who: 'a', at: now });
  await bad('idée : document géant (30 champs)', 'ideas', 'i2', Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['f' + i, 1])));

  // ----- appareils de notification : un document par connexion (identifiant = uid), profil valide, pas d'inondation
  const dev = (d, id, data) => setDoc(doc(d, 'foyers', C, 'devices', id), Object.assign({ token: 'tok', who: 'a', updatedAt: now }, data || {}));
  await t('appareil : enregistrement sous son propre identifiant : accepté', () => assertSucceeds(dev(db, 'u1')));
  await t('appareil : écrire dans le document d\'un autre : refusé', () => assertFails(dev(db, 'u2')));
  await t('appareil : un autre ne peut pas modifier mon appareil', async () => { await assertFails(updateDoc(doc(db2, 'foyers', C, 'devices', 'u1'), { who: 'b' })); });
  await t('appareil : l\'ancien format d\'identifiant ne peut plus être créé', () => assertFails(dev(db, 'dabc123')));
  await t('appareil : profil invalide : refusé', () => assertFails(dev(db, 'u1', { who: '<img>' })));
  await t('appareil : mise à jour de son propre profil : acceptée', () => assertSucceeds(updateDoc(doc(db, 'foyers', C, 'devices', 'u1'), { who: 'c', updatedAt: now })));
  await t('appareil : jeton énorme : refusé', () => assertFails(dev(db, 'u1', { token: 'x'.repeat(1001) })));
  await t('appareil : suppression de son propre appareil : acceptée', () => assertSucceeds(deleteDoc(doc(db, 'foyers', C, 'devices', 'u1'))));
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'foyers', C, 'devices', 'dold1'), { token: 't', who: 'a', updatedAt: 1 }); });
  await t('appareil : nettoyage d\'un ancien appareil (ancien format) : accepté', () => assertSucceeds(deleteDoc(doc(db, 'foyers', C, 'devices', 'dold1'))));
  await t('compteurs et journaux du serveur : illisibles et non modifiables par l\'application', async () => {
    await assertFails(setDoc(D(db, 'quota', '2026-12-15'), { n: 0, at: now }));
    await assertFails(setDoc(D(db, 'reminderLog', 'x'), { at: now }));
  });

  console.log(ko ? 'ÉCHECS : ' + ko : 'TOUT PASSE (' + ok + ')');
  await env.cleanup(); process.exit(ko ? 1 : 0);
})();
