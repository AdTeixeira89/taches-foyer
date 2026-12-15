# Tests de la validation douce des points

- `validation.local.js` : navigateur (Playwright), mode local, horloge simulée. Couvre : points en attente puis confirmation automatique après le délai, file « Points à confirmer » des parents, double validation, fausse tâche supprimée (points, tickets et badges annulés, trace dans l'historique, retour en arrière), réglages réservés aux parents, anciennes données.
- `points.rules.test.js` : règles Firestore (émulateur) : une seule validation par tâche et par personne, transitions permises, aucune suppression.
- Fonctions : `cd functions && node --test`.

Ces fichiers ne sont pas utilisés par l'application.

# Tests repas, courses et commande guidée

- `shop.unit.js` : Node seul, sans navigateur. Lecture d'un ingrédient, regroupement et addition des quantités (compatibles ou non), plat répété, copie d'une semaine, mémo du drive.
- `shop.local.js` : navigateur (Playwright), mode local. Saisie « 2 gousses d'ail », anciennes données, ingrédients de la semaine regroupés, copie d'une semaine, plats favoris, rappel doux d'un plat répété, commande guidée complète (produit habituel, question sur l'article précédent, « pas trouvé », payée, reçue), mémo du drive.

