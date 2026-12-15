# Tests de la validation douce des points

- `validation.local.js` : navigateur (Playwright), mode local, horloge simulée. Couvre : points en attente puis confirmation automatique après le délai, file « Points à confirmer » des parents, double validation, fausse tâche supprimée (points, tickets et badges annulés, trace dans l'historique, retour en arrière), réglages réservés aux parents, anciennes données.
- `points.rules.test.js` : règles Firestore (émulateur) : une seule validation par tâche et par personne, transitions permises, aucune suppression.
- Fonctions : `cd functions && node --test`.

Ces fichiers ne sont pas utilisés par l'application.
