# Séparer le développement (Mac) et la production (site en ligne)

Aujourd'hui, le Mac et le futur site en ligne utilisent **la même base de données**. Un essai sur le Mac (compte de test,
réservation, script) touche donc les vraies données. Avant l'ouverture, le Mac doit travailler sur un **projet Firebase
séparé**, avec ses propres comptes et données de démonstration. Le code est prêt : il suffit de créer ce projet.

## Ce qui est déjà en place dans le code

- Le réglage **`HAVEN_FIREBASE=dev`** fait utiliser au site et au serveur le fichier `firebase-applet-config.dev.json`
  au lieu de `firebase-applet-config.json`.
- Le serveur **refuse de démarrer** avec ce réglage en production : le site en ligne utilise toujours le vrai projet.
- `firebase.json`, `firestore.rules` et `firestore.indexes.json` décrivent la base (règles, index, suppression
  automatique) pour la recréer à l'identique dans le nouveau projet.

## Ce qu'il faut faire (Paul)

1. Console Firebase › **Ajouter un projet** › nom : `haven-dev`. Pas besoin de Google Analytics.
2. Dans `haven-dev` :
   - **Authentication** › Commencer › activer « Adresse e-mail/Mot de passe » (et Google si besoin) ; ajouter
     `macbook-pro-de-desplanques.local` dans Settings › Authorized domains ;
   - **Firestore Database** › Créer une base nommée `haven`, emplacement `eur3` ou Londres comme la base actuelle,
     **en mode production** (les règles seront publiées ensuite) ;
   - **Paramètres du projet** › Vos applications › ajouter une **application Web** : Firebase affiche un bloc
     `firebaseConfig` (clés publiques, sans secret).
3. Me transmettre ce bloc `firebaseConfig` (il n'est pas secret : il est visible par tout visiteur du site).

## Ce que je fais ensuite (Claude)

1. Créer `firebase-applet-config.dev.json` avec ce bloc et la base `haven`.
2. Publier les règles et la suppression automatique sur `haven-dev`.
3. Ajouter `HAVEN_FIREBASE=dev` au fichier `.env` du Mac.
4. Recréer des comptes, annonces et situations de démonstration dans `haven-dev`.
5. Vérifier que le Mac n'écrit plus rien dans le vrai projet.

Stripe reste en **mode test** sur le Mac et Resend n'envoie qu'à l'adresse de test : seules les clés en ligne (Render)
seront les vraies.
