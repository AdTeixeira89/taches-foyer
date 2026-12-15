# Publier Family Play sur Google Play

Family Play est une application web (PWA). Pour Google Play, on l'emballe dans une coque Android
(*Trusted Web Activity*) qui ouvre la page en plein écran : les mises à jour de l'application web
sont ensuite automatiques, sans republier sur le store. Ce dossier contient les visuels et les textes ;
la coque Android (fichier `.aab`) se génère avec un outil (étape 3).

> **À lire en premier : `PUBLICATION.md`** (ce qui dépend de Firebase Blaze, domaine et DNS, empreinte `assetlinks.json`,
> réponses « Sécurité des données » à jour, position honnête sur les enfants, droits minimaux du déploiement, liste de ce qui reste à faire).

> Les règles de Google Play changent : vérifie les chiffres et les formulaires directement dans la
> Play Console. Ces étapes n'ont pas pu être testées de bout en bout depuis le dépôt.

## Ce qui est déjà prêt dans le dépôt

- `manifest.json` complet : identifiant, icônes (dont **maskable**), catégories, captures d'écran.
- `firebase-messaging-sw.js` : service worker (ouverture hors connexion + notifications), enregistré par l'application en https.
- `confidentialite.html` et `suppression.html` : politique de confidentialité et page « supprimer mes données » (à compléter : champs jaunes `[...]`).
- **Suppression du foyer depuis l'application** : Réglages, « Mes données », « Supprimer ce foyer et toutes ses données » (fonction `deleteFoyer`, à déployer : étape 2).
- `.well-known/assetlinks.json` : modèle à compléter (étape 5) ; `.nojekyll` pour que GitHub Pages le publie.
- `play/assets/` : icône 512 px, image de présentation 1024 × 500, 4 captures d'écran 1080 × 1920 (données de démonstration).

## Étapes

### 1. Un nom de domaine (bloquant)
Android ne considère l'application « de confiance » (sans barre d'adresse) que si le fichier
`https://<domaine>/.well-known/assetlinks.json` existe **à la racine du domaine**. L'adresse actuelle
`adteixeira89.github.io/taches-foyer/` est un sous-dossier : cela ne marche pas.
- Achète un domaine (quelques euros par an), par exemple `familyplay.fr`.
- GitHub : dépôt `taches-foyer`, Settings, Pages, **Custom domain**, puis suis les instructions DNS (enregistrements `A` / `CNAME`) et coche *Enforce HTTPS*.
- Firebase : console, Authentication, Settings, **Authorized domains** : ajoute le domaine.
- Mets à jour l'adresse du site (`SITE`) dans `functions/index.js` et redéploie les fonctions, sinon les notifications ouvriront l'ancienne adresse.

### 2. Déployer la fonction de suppression
Dans Cloud Shell :

```
cd ~/taches-foyer && git checkout main && git pull && npx -y firebase-tools@15 deploy --only functions --project taches-foyer --force
```

### 3. Générer l'application Android
1. Va sur <https://www.pwabuilder.com>, entre l'adresse de ton site (avec ton domaine), lance l'analyse.
2. « Package for stores », Android. Choisis un **nom de paquet** définitif (par exemple `fr.familyplay.app` : impossible à changer ensuite), nom « Family Play », *Notification delegation* activée, *Signing key* : « New ».
3. Télécharge l'archive : elle contient le fichier `.aab`, la **clé de signature** avec son mot de passe, et un `assetlinks.json`.
4. **Garde la clé et son mot de passe en lieu sûr**, hors du dépôt.

Alternative en ligne de commande : Bubblewrap (`npx @bubblewrap/cli init --manifest=https://<domaine>/manifest.json`, puis `npx @bubblewrap/cli build`).

### 4. Console Google Play
1. « Créer une application » : nom *Family Play*, langue française, application (pas jeu), gratuite.
2. Téléverse le `.aab` dans une version de **test interne** et laisse *Play App Signing* activé (par défaut).
3. Remplis la fiche avec les textes ci-dessous et les images de `play/assets/`.
4. Remplis les déclarations (réponses proposées plus bas).

### 5. Lier l'application au site (Digital Asset Links)
Dans la Play Console, Intégrité de l'application, Signature d'application : copie l'**empreinte SHA-256 du certificat de signature de l'application** (celle de Google, pas seulement celle de ta clé d'envoi). Remplis `.well-known/assetlinks.json` avec le nom de paquet et cette empreinte (tu peux en ajouter plusieurs), publie sur `main`, puis vérifie que `https://<domaine>/.well-known/assetlinks.json` s'ouvre. Teste sur un téléphone Android : l'application doit s'ouvrir **sans barre d'adresse**.

### 6. Compléter les pages légales
Dans `confidentialite.html` et `suppression.html`, remplace les champs jaunes (éditeur, e-mail de contact). Indique l'adresse de `confidentialite.html` comme **politique de confidentialité** dans la Play Console, et celle de `suppression.html` comme **lien de suppression des données** (déclaration « Sécurité des données »).

### 7. Tests avant la production
Pour un compte développeur **personnel** récent, Google exige en général un **test fermé avec au moins 12 testeurs pendant 14 jours d'affilée** avant d'autoriser la production (chiffres à vérifier dans la console). Invite 12 personnes par e-mail, demande-leur d'installer et d'ouvrir l'application. Un compte « organisation » n'a pas cette obligation.

### 8. Production
Demande l'accès à la production, ajoute les notes de version, envoie en examen (quelques jours).

## Textes de la fiche (français)

**Nom** (30 caractères max) : Family Play

**Description courte** (80 max) :

> Tâches, courses, repas et défis : toute la famille s’organise ensemble.

**Description complète** (4000 max) :

> Family Play aide toute la famille à s'organiser, simplement et avec le sourire.
>
> • TÂCHES PARTAGÉES : chacun a sa colonne, on se confie des tâches, on les termine ensemble (plusieurs participants possibles) et on gagne des points.
> • CALENDRIER FAMILIAL : rendez-vous, activités et anniversaires au même endroit, avec un rappel la veille.
> • LISTE DE COURSES EN DIRECT : tout le monde ajoute ce qu'il faut acheter, classé par rayon. On coche en magasin et on prépare la commande au drive article par article.
> • REPAS DE LA SEMAINE : midi et soir, avec des idées de recettes (rapides, protéinées, végétariennes, légères…) et les ingrédients envoyés dans la liste de courses.
> • DÉFIS ET RÉCOMPENSES : points, niveaux, badges, défi de la famille, jokers, roulette des récompenses et classement bienveillant : personne ne perd jamais de points.
> • NOTIFICATIONS UTILES : tâche confiée, rappel à l'heure choisie, tâche terminée, événement de demain.
> • UN CODE PAR MEMBRE : chaque téléphone reste relié à son profil.
>
> Sans publicité, sans suivi. Pas de compte à créer : un foyer, un code, et c'est parti. L'organisateur peut supprimer le foyer et toutes ses données à tout moment depuis les Réglages.

**Catégorie** : Style de vie (ou Productivité). **Coordonnées** : e-mail de contact, site web.

## Déclarations (réponses proposées, à vérifier)

**Accès à l'application** : l'application demande un code de foyer. Fournis aux relecteurs de Google un foyer de démonstration (code du foyer + code personnel), ou explique qu'il suffit de toucher « Créer un foyer » à l'ouverture.

**Publicités** : aucune.

**Sécurité des données** (« Data safety ») :

| Question | Réponse proposée |
|---|---|
| L'application collecte-t-elle des données ? | Oui |
| Données partagées avec des tiers ? | Non (Google Firebase est un prestataire technique qui traite les données pour l'application) |
| Types de données collectées | Contenu généré par l'utilisateur (tâches, listes de courses, repas, plats favoris, prénoms saisis, photo de profil facultative) ; identifiants d'appareil ou autres (identifiant anonyme de connexion, jeton de notification) |
| Finalité | Fonctionnalités de l'application |
| Données chiffrées en transit ? | Oui (HTTPS) |
| L'utilisateur peut demander la suppression ? | Oui : dans l'application (Réglages) et via la page `suppression.html` |
| Avis envoyés par les utilisateurs (formulaire « Mon avis ») | Contenu généré par l'utilisateur, facultatif, anonyme (aucun nom ni e-mail) : à inclure dans les données collectées |
| Photo de profil (facultative, 96 px, visible du foyer seulement, retirable) | Photos : collectée, facultative, fonctionnalités de l'application, non partagée |
| Collecte facultative ? | Les notifications (jeton) sont facultatives |

**Classification du contenu** (questionnaire IARC) : pas de violence, de contenu sexuel, de jeux d'argent (la roulette gagne des récompenses familiales, pas d'argent), de langage grossier ni d'achats : résultat attendu « Tous publics ».

**Public cible** : à décider (voir `PUBLICATION.md`, § 6). Si l'application est présentée comme destinée aux **enfants de moins de 13 ans**, la politique « Familles » de Google s'applique (règles plus strictes). L'option la plus simple : public cible « adultes » (les parents organisent, les enfants utilisent sous leur responsabilité). Google peut toutefois juger qu'une application attire les enfants : vérifie la formulation de la fiche.

**Autorisations** : notifications (Android 13 et plus : l'application les demande au moment d'activer les notifications).

## Mettre à jour les règles et les fonctions
Quand le dépôt change `firestore.rules` ou le dossier `functions/` (nouveaux types de notifications, avis, suppression du foyer), il faut les republier dans Cloud Shell : `cd ~/taches-foyer && git checkout main && git pull && npx -y firebase-tools@15 deploy --only functions,firestore --project taches-foyer --force`.

## Lire les avis des utilisateurs
Les avis envoyés avec « Mon avis » (menu Plus, ou Réglages, Mes données) sont rangés dans la collection **`retours`** de Firestore : console Firebase, projet `taches-foyer`, Firestore Database, collection `retours` (type, message, note, écran, version, date). Ils sont anonymes. Les règles Firestore (`firestore.rules`) doivent être republiées pour autoriser cette collection.

## Mises à jour ensuite
Les changements de l'application web (`index.html`) sont visibles tout de suite dans l'application Android. Il ne faut republier un `.aab` que pour changer l'icône, le nom, le nom de domaine ou la version minimale d'Android.
