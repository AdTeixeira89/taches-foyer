// Lancer (depuis un dossier où @firebase/rules-unit-testing et firebase sont installés) :
//   npx firebase-tools emulators:exec --only firestore --project demo-family "node tests/points.rules.test.js"
// Règles Firestore : points (validation douce, doublons, annulation, pas de suppression)
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, updateDoc, deleteDoc } = require('firebase/firestore');
const fs = require('fs'), path = require('path');
let ok = 0, ko = 0;
const t = async (nom, fn) => { try { await fn(); ok++; console.log('OK  ' + nom); } catch (e) { ko++; console.log('KO  ' + nom + ' : ' + (e.message || e).toString().slice(0, 200)); } };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-family', firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
  const db = env.authenticatedContext('u1').firestore(), db2 = env.authenticatedContext('u2').firestore(), anon = env.unauthenticatedContext().firestore();
  const C = 'ABCD2345EFGH';
  const P = (d, id) => doc(d, 'foyers', C, 'points', id);
  const pend = { taskId: 'tk1', title: 'Ranger', who: 'c', pts: 5, day: '2026-12-09', week: '2026-12-07', at: 1000, status: 'pending', confirmAt: 5000, by: 'c' };

  await t('création d\'un point en attente : accepté', () => assertSucceeds(setDoc(P(db, 'tk1_c'), pend)));
  await t('sans connexion : refusé', () => assertFails(setDoc(P(anon, 'z_c'), Object.assign({}, pend, { taskId: 'z' }))));
  await t('lecture : acceptée', () => assertSucceeds(getDoc(P(db2, 'tk1_c'))));
  await t('double validation (autre appareil, même contenu) : sans effet', () => assertSucceeds(setDoc(P(db2, 'tk1_c'), pend)));
  await t('double validation avec une autre heure : refusée (un seul point)', () => assertFails(setDoc(P(db2, 'tk1_c'), Object.assign({}, pend, { at: 2000, confirmAt: 6000 }))));
  await t('double validation en « confirmé » direct : refusée', () => assertFails(setDoc(P(db2, 'tk1_c'), Object.assign({}, pend, { status: 'confirmed', at: 2000 }))));
  await t('identifiant qui ne correspond pas à tâche_personne : refusé', () => assertFails(setDoc(P(db, 'autre'), Object.assign({}, pend, { taskId: 'tk9' }))));
  await t('ancien identifiant (tâche seule, anciennes versions) : accepté', () => assertSucceeds(setDoc(P(db, 'tk2'), { taskId: 'tk2', title: 'Vieux', who: 'a', pts: 2, day: '2026-12-09', week: '2026-12-07', at: 1 })));
  await t('identifiant après annulation (_r2) : accepté', () => assertSucceeds(setDoc(P(db, 'tk1_c_r2'), Object.assign({}, pend, { at: 3000 }))));
  await t('création directement annulée : refusée', () => assertFails(setDoc(P(db, 'tk3_c'), Object.assign({}, pend, { taskId: 'tk3', status: 'cancelled' }))));
  await t('création avec statut inconnu : refusée', () => assertFails(setDoc(P(db, 'tk4_c'), Object.assign({}, pend, { taskId: 'tk4', status: 'gold' }))));
  await t('points non numériques : refusés', () => assertFails(setDoc(P(db, 'tk5_c'), Object.assign({}, pend, { taskId: 'tk5', pts: '5' }))));
  await t('confirmation par un parent : acceptée', () => assertSucceeds(updateDoc(P(db, 'tk1_c'), { status: 'confirmed', confirmedAt: 2500, confirmedBy: 'a' })));
  await t('confirmation automatique rejouée (déjà confirmé par un parent) : refusée', () => assertFails(updateDoc(P(db2, 'tk1_c'), { status: 'confirmed', auto: true, confirmedAt: 5000 })));
  await t('retour en arrière confirmé -> en attente : refusé', () => assertFails(updateDoc(P(db, 'tk1_c'), { status: 'pending' })));
  await t('changer les points d\'un point confirmé : refusé', () => assertFails(updateDoc(P(db, 'tk1_c'), { pts: 9 })));
  await t('changer la personne : refusé', () => assertFails(updateDoc(P(db, 'tk1_c'), { who: 'b' })));
  await t('confirmation automatique d\'un point en attente : acceptée', async () => {
    await setDoc(P(db, 'tk6_c'), Object.assign({}, pend, { taskId: 'tk6' }));
    await assertSucceeds(updateDoc(P(db, 'tk6_c'), { status: 'confirmed', auto: true, confirmedAt: 5000 }));
    await assertSucceeds(updateDoc(P(db2, 'tk6_c'), { status: 'confirmed', auto: true, confirmedAt: 5000 }));  // second appareil : identique
  });
  await t('ajustement des points à la confirmation : accepté', async () => {
    await setDoc(P(db, 'tk7_c'), Object.assign({}, pend, { taskId: 'tk7' }));
    await assertSucceeds(updateDoc(P(db, 'tk7_c'), { status: 'confirmed', confirmedAt: 1, confirmedBy: 'a', pts: 3 }));
  });
  await t('annulation (tâche supprimée) d\'un point confirmé : acceptée', () => assertSucceeds(updateDoc(P(db, 'tk1_c'), { status: 'cancelled', cancelledAt: 9, cancelledBy: 'c', cancelReason: 'deleted', wasStatus: 'confirmed' })));
  await t('annulation d\'un ancien point sans statut : acceptée', () => assertSucceeds(updateDoc(P(db, 'tk2'), { status: 'cancelled', cancelledAt: 9, cancelledBy: 'a', cancelReason: 'deleted', wasStatus: 'confirmed' })));
  await t('annulation d\'un point en attente (« pas cette fois ») : acceptée', async () => {
    await setDoc(P(db, 'tk8_c'), Object.assign({}, pend, { taskId: 'tk8' }));
    await assertSucceeds(updateDoc(P(db, 'tk8_c'), { status: 'cancelled', cancelledAt: 9, cancelledBy: 'a', cancelReason: 'declined', wasStatus: 'pending' }));
  });
  await t('un point annulé ne revient pas avec de nouveaux points : refusé', () => assertFails(updateDoc(P(db, 'tk1_c'), { status: 'confirmed', pts: 50 })));
  await t('annuler la suppression (rétablir le point) : accepté', () => assertSucceeds(updateDoc(P(db, 'tk1_c'), { status: 'confirmed', restoredAt: 10 })));
  await t('suppression d\'un point : refusée (même annulé)', async () => {
    await assertFails(deleteDoc(P(db, 'tk1_c')));
    await assertFails(deleteDoc(P(db, 'tk8_c')));
  });
  await t('suppression sans connexion : refusée', () => assertFails(deleteDoc(P(anon, 'tk2'))));
  await t('autres collections du foyer : inchangées (tâche, joker)', async () => {
    await assertSucceeds(setDoc(doc(db, 'foyers', C, 'tasks', 'x'), { title: 'a' }));
    await assertSucceeds(deleteDoc(doc(db, 'foyers', C, 'tasks', 'x')));
    await assertSucceeds(setDoc(doc(db, 'foyers', C, 'jokers', 'x'), { who: 'a' }));
  });
  await t('mauvais code de foyer : refusé', () => assertFails(setDoc(doc(db, 'foyers', 'court', 'points', 'x_c'), Object.assign({}, pend, { taskId: 'x' }))));
  console.log(ko ? 'ÉCHECS : ' + ko : 'TOUT PASSE (' + ok + ')');
  await env.cleanup(); process.exit(ko ? 1 : 0);
})();
