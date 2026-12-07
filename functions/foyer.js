'use strict';
/* Family Play : suppression d'un foyer (exigence du Play Store : pouvoir effacer ses données depuis l'application).
   Logique pure, testée dans foyer.test.js. Renvoie null si la suppression est permise, sinon {code, message} (codes d'erreur des fonctions « onCall »). */
const CODE_RE = /^[A-Z0-9]{12}$/;
const CONFIRM = 'SUPPRIMER';

// codes : contenu de settings/codes (ou null pour un ancien foyer sans codes) ; hasFamily : settings/family existe
function checkDeletion(data, codes, hasFamily){
  const d = data || {};
  if (!CODE_RE.test(String(d.code || ''))) return {code: 'invalid-argument', message: 'Code du foyer invalide.'};
  if (String(d.confirm || '').trim().toUpperCase() !== CONFIRM) return {code: 'failed-precondition', message: 'Confirmation manquante.'};
  if (codes) {
    // foyer avec codes personnels : seul l'organisateur peut supprimer, avec son code
    const admin = codes.admin, given = String(d.adminCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!admin || !codes.codes || !given || codes.codes[admin] !== given) return {code: 'permission-denied', message: 'Seul l’organisateur du foyer peut le supprimer.'};
    return null;
  }
  if (!hasFamily) return {code: 'not-found', message: 'Aucun foyer ne correspond à ce code.'};
  return null;
}

module.exports = {checkDeletion, CODE_RE, CONFIRM};
