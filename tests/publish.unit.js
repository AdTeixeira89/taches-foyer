// Contrôles de publication (aucun réseau) : node tests/publish.unit.js
// Erreurs : JSON invalide, e-mail privé dans une page légale, secret écrit en clair, workflow ouvert aux pull requests.
// Avertissements (non bloquants) : champs « à renseigner » ou modèle assetlinks.json pas encore complétés.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let ko = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'KO  ') + m); if (!c) ko++; };
const warn = (c, m) => { if (c) console.log('AVERT. ' + m); };

// assetlinks.json : JSON valide, structure attendue
let al; try { al = JSON.parse(read('.well-known/assetlinks.json')); } catch (e) { al = null; }
ok(Array.isArray(al) && al.length >= 1, 'assetlinks.json est un JSON valide');
const t = al && al[0] && al[0].target;
ok(t && t.namespace === 'android_app' && /handle_all_urls/.test(JSON.stringify(al[0].relation)), 'assetlinks.json : relation et espace de noms');
const fp = (t && t.sha256_cert_fingerprints) || [];
warn(/REMPLACER/.test(JSON.stringify(al)), 'assetlinks.json : nom de paquet / empreinte SHA-256 encore à renseigner (après création de l\'application dans la Play Console)');
ok(fp.every(x => /^REMPLACER/.test(x) || /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x)), 'assetlinks.json : chaque empreinte est un modèle ou un SHA-256 valide (32 octets)');

// pages légales : pas d'e-mail réel, champs à renseigner signalés
['confidentialite.html', 'suppression.html'].forEach(f => {
  const s = read(f);
  ok(!/[A-Za-z0-9._%+-]+@(gmail|outlook|hotmail|yahoo|icloud)\.[a-z]+/i.test(s), f + ' : aucune adresse e-mail personnelle');
  warn(/class="todo"/.test(s), f + ' : champs jaunes (éditeur, e-mail de contact) encore à renseigner');
});
const conf = read('confidentialite.html');
['Photo de profil', 'Jeton de notification', 'Identifiant anonyme', 'Enfants', 'Vos droits'].forEach(k => ok(conf.includes(k), 'confidentialite.html mentionne : ' + k));
ok(/suppression\.html/.test(conf) && /confidentialite\.html/.test(read('suppression.html')), 'les deux pages légales se renvoient l\'une à l\'autre');

// workflow de déploiement
const wf = read('.github/workflows/firebase-deploy.yml');
ok(!/pull_request/.test(wf.replace(/#.*$/gm, '')), 'workflow : aucun déclenchement par pull request');
ok(/permissions:\s*\n\s+contents: read/.test(wf), 'workflow : droits GitHub en lecture seule');
ok(/github\.ref == 'refs\/heads\/main'/.test(wf), 'workflow : limité à la branche main');
ok(!/-----BEGIN|"private_key"|AIza[0-9A-Za-z_-]{30}/.test(wf), 'workflow : aucune clé en clair');
const uses = (wf.match(/secrets\.FIREBASE_SERVICE_ACCOUNT/g) || []).length;
ok(uses === 2, 'workflow : le secret n\'est lu que par 2 étapes (vérification, authentification) : ' + uses);
ok(wf.indexOf('npm ci') < wf.indexOf('google-github-actions/auth') && wf.indexOf('npm test') < wf.indexOf('google-github-actions/auth'), 'workflow : installation et tests avant l\'authentification');
ok(!/echo\s+["']?\$\{?SA_KEY/.test(wf), 'workflow : la clé n\'est jamais affichée');

// dépôt : aucun secret
const all = ['index.html', 'firebase.json', '.firebaserc', 'manifest.json', 'functions/index.js'].map(read).join('\n');
ok(!/-----BEGIN (RSA )?PRIVATE KEY-----/.test(all) && !/"private_key_id"/.test(all), 'dépôt : aucune clé privée de compte de service');

// guide
const pub = read('play/PUBLICATION.md');
['Spark', 'Blaze', 'deleteFoyer', 'sendReminders', 'assetlinks', 'Data safety', 'Reste à faire'].forEach(k => ok(pub.includes(k), 'PUBLICATION.md couvre : ' + k));
console.log(ko ? ko + ' KO' : 'tout est OK');
process.exit(ko ? 1 : 0);
