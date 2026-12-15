# Tests de la validation douce des points

- `validation.local.js` : navigateur (Playwright), mode local, horloge simulée. Couvre : points en attente puis confirmation automatique après le délai, file « Points à confirmer » des parents, double validation, fausse tâche supprimée (points, tickets et badges annulés, trace dans l'historique, retour en arrière), réglages réservés aux parents, anciennes données.
- `points.rules.test.js` : règles Firestore (émulateur) : une seule validation par tâche et par personne, transitions permises, aucune suppression.
- Fonctions : `cd functions && node --test`.

Ces fichiers ne sont pas utilisés par l'application.

# Tests repas, courses et commande guidée

- `shop.unit.js` : Node seul, sans navigateur. Lecture d'un ingrédient, regroupement et addition des quantités (compatibles ou non), plat répété, copie d'une semaine, mémo du drive.
- `shop.local.js` : navigateur (Playwright), mode local. Saisie « 2 gousses d'ail », anciennes données, ingrédients de la semaine regroupés, copie d'une semaine, plats favoris, rappel doux d'un plat répété, commande guidée complète (produit habituel, question sur l'article précédent, « pas trouvé », payée, reçue), mémo du drive.

# Tests avatars

- `avatars.local.js` : navigateur (Playwright), mode local, horloge simulée. Les 22 avatars (deux yeux, sourire caché), galerie des Réglages (avatar, couleur, photo, membre ajouté), anciennes données, animations au repos, animations coupées par l'appareil, par le système (« réduire les animations ») ou par la famille, clin d'œil au toucher, clin d'œil une seule fois par validation, saut avec étoiles pour un ticket, photo (réduite, cadre animé, retirée).

# Tests des palettes colorées

- `themes.unit.js` : Node seul. Contraste AA (4,5:1) de 14 couples de couleurs pour chacune des trois palettes, en jour et en nuit, texte secondaire compris ; les couleurs de sens ne sont jamais redéfinies.
- `publish.unit.js` : Node seul. Publication : `assetlinks.json` valide (modèle ou SHA-256 de 32 octets), pages légales sans e-mail personnelle (avertit tant que les champs jaunes restent), workflow de déploiement (pas de pull request, branche `main`, secret limité à deux étapes, tests avant l'authentification, aucune clé en clair), `PUBLICATION.md` complet.
- `themes.local.js` : navigateur (Playwright). Sélecteur à vignettes, application immédiate, Jour / Nuit / Automatique (y compris téléphone en mode sombre), mémorisation par appareil, palette inconnue, couleurs de sens identiques.
