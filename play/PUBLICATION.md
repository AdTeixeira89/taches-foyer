# Publication : Google Play et Firebase, ce qui reste à faire

Ce document complète `GUIDE.md` (étapes détaillées et textes de la fiche). Il répond à trois questions :
qu'est-ce qui dépend de Firebase Blaze, que faut-il faire soi-même, et quels sont les points d'honnêteté
à respecter face à Google. Rien ici n'a été simulé : tout ce qui demande un compte, un domaine ou une
empreinte est listé en fin de page.

## 1. Spark ou Blaze : ce qui dépend des Cloud Functions

Le projet Firebase `taches-foyer` peut être repassé au forfait **Spark** (gratuit, sans carte bancaire).
Les Cloud Functions (v2) exigent **Blaze** pour être déployées ; sans elles :

| Fonction de l'application | Spark (sans Functions) | Blaze (avec Functions) |
|---|---|---|
| Foyer partagé, tâches, calendrier, points, défis, courses, repas, avatars, thèmes, règles de jeu | **Marche** (Firestore + Authentication, quotas gratuits) | Marche |
| Hors connexion, installation comme application (PWA), page publiée sur GitHub Pages | **Marche** | Marche |
| Règles Firestore (`firestore.rules`) : validation des données, anti-spam par champs bornés | **Marche** : les règles se déploient sur Spark | Marche |
| Validation douce des points (confirmation automatique au bout de N heures) | **Marche** : tout est calculé dans l'application | Marche |
| Codes personnels (verrouillage de confort) | **Marche** | Marche |
| Notifications : tâche confiée, terminée, joker, semaine (`notifyTask`, `notifyJoker`, `notifyEvent`, `notifyWeek`) | **Absentes** | Marchent |
| Rappels programmés (`sendReminders`, chaque minute), retards (`sendOverdue`, 9 h), veille d'événement (`sendEventReminders`, 18 h) | **Absents** | Marchent |
| Nettoyage nocturne des journaux (`purgeLogs`), plafond de 300 envois par foyer et par jour, 20 téléphones par foyer | **Absents** (ils ne servent qu'aux notifications) | Marchent |
| Suppression du foyer depuis les Réglages (`deleteFoyer`) | **Indisponible** : le bouton affiche « Le service de suppression n'est pas disponible » ; suppression par e-mail (page `suppression.html`) | Marche |
| Index composés (`firestore.indexes.json`) pour `sendReminders` / `sendOverdue` / `sendEventReminders` | Déployables, inutiles sans les fonctions | Utilisés |

À retenir :
- **Sans Blaze, l'application reste complète pour la famille** (tâches, points, courses, repas, calendrier). Il manque les notifications et la suppression en un bouton.
- **Pour Google Play, la suppression de données doit rester possible.** Soit Blaze (bouton `deleteFoyer`), soit un traitement manuel par e-mail avec délai annoncé dans `suppression.html` (acceptable pour la Play Console tant que l'adresse fonctionne et que la demande est honorée).
- L'usage d'une famille reste dans les quotas gratuits de Blaze ; l'alerte de budget (par exemple 1 €) protège d'un emballement. **Ne pas activer la facturation sans décision explicite du responsable du projet.**
- Le workflow GitHub déploie `functions` et `firestore` ensemble. Sur Spark, il échouera à l'étape des fonctions : lancer alors seulement `firebase deploy --only firestore:rules,firestore:indexes --project taches-foyer` à la main.

## 2. Nom de domaine (sans lui, pas de barre d'adresse masquée dans Android)

1. Acheter un domaine, par exemple `familyplay.fr`. Choisir le sous-domaine d'application, par exemple `app.familyplay.fr`.
2. **GitHub Pages** : dépôt, Settings, Pages, *Custom domain* = `app.familyplay.fr`, cocher *Enforce HTTPS* (une fois le certificat émis, quelques minutes).
3. **DNS** chez le registrar :
   - sous-domaine : un enregistrement `CNAME` `app` → `adteixeira89.github.io` ;
   - domaine racine (si utilisé à la place) : quatre enregistrements `A` vers les adresses indiquées par GitHub (185.199.108.153, .109.153, .110.153, .111.153), et `AAAA` correspondants.
4. **Firebase** : console, Authentication, Settings, *Authorized domains* : ajouter `app.familyplay.fr` (sinon la connexion anonyme est refusée).
5. **Google Cloud** : si une clé API est restreinte à des référents HTTP, y ajouter `https://app.familyplay.fr/*`.
6. **Code** : changer `SITE` dans `functions/index.js` (liens des notifications), `start_url`/`scope` de `manifest.json` s'ils sont absolus, redéployer les fonctions, puis publier sur `main`.
7. Vérifier : `https://app.familyplay.fr/.well-known/assetlinks.json` s'ouvre (le dépôt contient `.nojekyll` pour que ce dossier soit publié).

## 3. assetlinks.json : l'empreinte ne peut pas être inventée

`.well-known/assetlinks.json` contient volontairement des **valeurs à remplacer**
(`REMPLACER.PAR.LE.NOM.DE.PAQUET`, `REMPLACER:PAR:LEMPREINTE…`). La vraie empreinte n'existe qu'après la
création de l'application dans la Play Console :

1. Créer l'application, téléverser un premier `.aab` (test interne).
2. Play Console, *Test et publication*, *Intégrité de l'application*, *Signature d'application* : copier l'**empreinte SHA-256 du certificat de signature de l'application** (clé gérée par Google). Si une clé d'envoi existe aussi, on peut ajouter les deux empreintes (tableau).
3. Remplacer le nom de paquet (exactement celui de l'application) et l'empreinte dans le fichier, publier sur `main`, tester sur un téléphone : pas de barre d'adresse.

Tant que ces valeurs sont des modèles, l'application s'ouvre avec une barre d'adresse : sans danger, mais à corriger avant la production.

## 4. Pages légales

`confidentialite.html` et `suppression.html` sont complètes sur le fond (données, avatars et photos facultatives,
tickets, notifications, suppression, droits, enfants). Il reste **deux champs jaunes** à remplir, qu'il ne faut pas
inventer : le **nom de l'éditeur** et l'**adresse e-mail de contact** (une adresse dédiée à l'application est
préférable à une adresse personnelle, puisqu'elle sera publique). Le test `tests/publish.unit.js` signale tant qu'ils
restent à remplir (avertissement, pas une erreur).

## 5. Sécurité des données (Data safety) : réponses mises à jour

| Question | Réponse |
|---|---|
| Collecte de données | Oui |
| Partage avec des tiers | Non (Google Firebase agit comme sous-traitant technique) |
| Contenu généré par l'utilisateur | Oui : prénoms ou surnoms, tâches, événements, listes de courses, repas, plats favoris, avis (facultatif) |
| **Photos** | Oui, **facultatif** : une photo de profil réduite (96 px) peut être ajoutée ; elle n'est lisible que par le foyer et se retire à tout moment. À déclarer sous *Photos et vidéos*, collecte facultative, finalité « fonctionnalités de l'application » |
| Identifiants | Identifiant anonyme de connexion ; jeton de notification (facultatif) |
| Localisation, contacts, finances, santé, historique de navigation, microphone | Non |
| Chiffrement en transit | Oui (HTTPS) |
| Suppression à la demande | Oui : dans l'application (si le service de suppression est actif) et par la page `suppression.html` |
| Publicité, mesure d'audience, suivi | Aucun |
| Commande au drive | Aucune donnée de paiement ni identifiant du drive : l'application ne fait que garder une liste et une note « payée » partagée |

## 6. Familles et enfants : à dire honnêtement

- Les enfants utilisent l'application ; elle est **conçue pour la famille**, pas pour les enfants seuls : le parent crée le foyer, choisit les prénoms, garde le code. Aucune collecte hors de ce que le parent saisit, ni publicité, ni mesure d'audience.
- Dans la Play Console, deux positions honnêtes :
  1. **Public cible : adultes** (parents) et préciser que l'application est utilisée par la famille sous la responsabilité d'un parent ; ou
  2. **Public cible incluant les moins de 13 ans** : alors la politique « Familles » s'applique (pas de publicité, déclarations strictes, SDK conformes). L'application s'y prête (aucune pub, aucun suivi, photo facultative), mais cela engage davantage.
- **Ne pas** choisir « adultes » si l'on affiche des visuels clairement destinés aux enfants (avatars d'animaux, roulette) en prétendant le contraire : Google peut juger qu'une application attire les enfants. Les captures de `play/assets/` montrent un usage familial ; garder la description de la fiche cohérente (« toute la famille »).
- La roulette ne gagne que des récompenses familiales choisies par les parents, jamais d'argent : pas de jeu d'argent au sens du questionnaire IARC.
- Les codes personnels et la validation douce des points sont un confort : ils ne remplacent pas la surveillance d'un parent.

## 7. Déploiement automatique : droits minimaux

Le workflow `.github/workflows/firebase-deploy.yml` n'utilise **pas** de clé en clair dans le dépôt : le secret
GitHub `FIREBASE_SERVICE_ACCOUNT` (clé JSON d'un compte de service dédié). Garde-fous déjà en place : pas de
déclenchement par pull request, branche `main` seulement, secret limité aux deux étapes qui en ont besoin,
installation et tests avant l'authentification, droits GitHub en lecture seule.

Compte de service dédié (console Google Cloud, IAM) : ne pas lui donner « Propriétaire » ni « Éditeur ». Rôles à
vérifier dans la console au moment de la création, d'après le message d'erreur du déploiement si l'un manque :
- *Administrateur Cloud Functions* (déploiement des fonctions) ;
- *Utilisateur du compte de service* sur le compte de calcul des fonctions ;
- *Administrateur des règles de sécurité Firebase* (publication de `firestore.rules`) ;
- *Administrateur d'index Cloud Datastore* (publication des index) ;
- *Administrateur Artifact Registry* ou *Rédacteur* et *Éditeur Cloud Build* (construction des fonctions, si le déploiement le demande).
Ne **jamais** copier la clé dans le dépôt, un message ou un ticket. Supprimer la clé si elle a fuité (IAM, comptes de service, clés).
Amélioration possible : *Workload Identity Federation* (action `google-github-actions/auth` sans clé JSON) ; et protéger la
branche `main` (revue obligatoire) pour que personne ne puisse modifier le workflow sans relecture.

## 8. Reste à faire par le responsable du projet (liste courte)

1. Choisir et acheter le **nom de domaine** ; configurer DNS, GitHub Pages, domaines autorisés Firebase (§ 2).
2. Donner le **nom de l'éditeur** et l'**e-mail de contact public** (§ 4), à mettre dans les deux pages légales.
3. Créer le **compte développeur Google Play** (frais uniques ; vérification d'identité) et choisir le **nom de paquet** définitif.
4. Générer le `.aab` (PWABuilder), le téléverser en test interne, copier l'**empreinte SHA-256** de la signature Play dans `assetlinks.json` (§ 3).
5. Décider **Blaze ou Spark** (§ 1) ; en cas de Blaze, régler une alerte de budget ; republier règles, index et fonctions.
6. Ajouter le secret GitHub `FIREBASE_SERVICE_ACCOUNT` (compte de service aux droits minimaux, § 7) si le déploiement automatique est souhaité.
7. Remplir la Play Console : fiche, Data safety (§ 5), public cible (§ 6), classification, compte de démonstration.
8. Test fermé : **12 testeurs, 14 jours** si le compte est personnel et récent ; puis production.
