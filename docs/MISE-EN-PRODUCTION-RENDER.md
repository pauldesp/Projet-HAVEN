# Mettre Haven en ligne sur Render — notice pas à pas

Cette notice est écrite pour Paul. Les étapes marquées **(Claude)** peuvent m'être demandées dans une conversation ;
les autres se font dans les sites de Render, Firebase, Stripe, Resend et du fournisseur du nom de domaine.

Aucun secret (clé, mot de passe) ne doit jamais être écrit dans GitHub ni collé dans une conversation : ils se saisissent
directement dans Render.

## Comment ça marche, en bref

- Le code est sur GitHub. On travaille sur la branche **`main`** ; seule la branche **`production`** est mise en ligne.
- À chaque envoi sur GitHub, une **vérification automatique** (types, tests, compilation) s'affiche : coche verte ou
  croix rouge à côté de l'enregistrement, dans l'onglet « Actions » du dépôt.
- Render lit le fichier `render.yaml` du dépôt : un service web, **une seule instance toujours active**, à **Francfort**
  (en Europe, comme la base de données), qui se met à jour tout seul quand la branche `production` change.
- Render vérifie toutes les minutes que le site répond (`/api/health`) et le redémarre s'il ne répond plus.

## Étape 1 — Préparer (une seule fois)

1. **Créer un compte Render** sur render.com, avec la double authentification activée.
2. **Passer le dépôt GitHub en privé** (GitHub › Settings › General › Danger Zone › Change visibility), puis autoriser
   Render à lire le dépôt quand il le demande.
3. **Créer la branche `production`** **(Claude)** : je la crée à partir de `main` une fois la vérification verte.
4. **Créer la clé Firebase pour Render** : console Firebase › Paramètres du projet (roue dentée) › Comptes de service ›
   « Générer une nouvelle clé privée ». Un fichier `.json` se télécharge. Ne l'envoyez à personne.

## Étape 2 — Créer le service sur Render

1. Render › **New** › **Blueprint** › choisir le dépôt `Projet-HAVEN`. Render lit `render.yaml` et propose le service
   « haven ». Validez.
2. Render demande les valeurs marquées « à saisir » : remplissez-les (voir le tableau ci-dessous). En cas de doute,
   laissez vide et revenez plus tard dans **Environment**.
3. Dans le service › **Environment** › **Secret Files** › **Add Secret File** :
   - nom : `firebase-admin.json`
   - contenu : ouvrez le fichier téléchargé à l'étape 1.4 avec TextEdit, copiez tout, collez.
   - Enregistrez, puis **supprimez le fichier téléchargé** de votre Mac (et videz la corbeille).
4. Lancez le premier déploiement (**Manual Deploy** › **Deploy latest commit**). Il dure quelques minutes.
5. Ouvrez l'adresse fournie par Render (`https://haven-xxxx.onrender.com/api/health`) : vous devez lire
   `"status":"ok"`.

| Valeur | Quoi mettre |
|---|---|
| `APP_ORIGIN` | l'adresse publique du site, par exemple `https://havencoloc.fr` (d'abord l'adresse onrender.com) |
| `PAYMENT_MODE` | `STRIPE` |
| `STRIPE_SECRET_KEY` | clé secrète Stripe (`sk_test_…` pour un premier essai, puis `sk_live_…`) |
| `STRIPE_WEBHOOK_SECRET` / `STRIPE_CONNECT_WEBHOOK_SECRET` | secrets des deux webhooks (étape 4) |
| `RESEND_API_KEY` | clé Resend |
| `EMAIL_FROM` / `EMAIL_REPLY_TO` | adresses d'expédition et de réponse, sur le domaine validé chez Resend |
| `HAVEN_TEAM_EMAIL` | adresse qui reçoit les alertes de l'équipe |
| `RESERVATION_EMAIL_ENABLED` / `RESEND_TEMPLATES_ENABLED` | `true` une fois le domaine Resend validé |
| `GOOGLE_MAPS_PLATFORM_KEY` | clé publique Google Maps (facultative) |

## Étape 3 — Nom de domaine

1. Render › service › **Settings** › **Custom Domains** › ajouter `havencoloc.fr` et `www.havencoloc.fr`.
2. Render affiche les enregistrements DNS à créer : recopiez-les chez Gandi (Domaine › Enregistrements DNS).
3. Le certificat HTTPS se crée tout seul (quelques minutes à quelques heures).
4. Mettez `APP_ORIGIN` à jour avec la vraie adresse, puis **(Claude)** je vérifie les liens des e-mails.
5. Ajoutez le domaine dans Firebase › Authentication › Settings › **Authorized domains**.

## Étape 4 — Stripe et Resend

- **Stripe** › Développeurs › Webhooks : créer deux points de terminaison, `https://havencoloc.fr/api/stripe/webhook`
  (paiements) et `https://havencoloc.fr/api/stripe/connect-webhook` (comptes des propriétaires, « événements des comptes
  connectés »). La liste des événements à cocher est dans `docs/A-FAIRE.md` (section Paiements Stripe). Copier chaque
  « secret de signature » dans Render (`STRIPE_WEBHOOK_SECRET` et `STRIPE_CONNECT_WEBHOOK_SECRET`).
- **Resend** : ajouter le domaine, recopier les enregistrements SPF, DKIM et DMARC chez Gandi, attendre la validation.

## Mettre à jour le site ensuite

1. On travaille sur `main` ; je vous dis quand la vérification automatique est verte.
2. Quand vous voulez publier, demandez-moi **« publie en production »** : j'envoie `main` sur `production`, Render
   reconstruit et remplace le site sans coupure (quelques minutes).
3. Contrôlez `https://havencoloc.fr/api/health` puis le parcours principal (recherche, fiche, réservation).

## Revenir en arrière en cas de problème

Render › service › **Events** : chaque mise en ligne y figure. Sur la précédente, cliquez **Rollback** : l'ancienne version
revient en une minute. Prévenez-moi ensuite pour corriger, puis republier.

## Être prévenu si le site tombe

Render redémarre seul un site bloqué, mais ne vous prévient pas forcément. Créez une surveillance gratuite (par exemple
UptimeRobot) sur `https://havencoloc.fr/api/health`, avec une alerte par e-mail ou SMS.

## Bon à savoir

- Les **tâches automatiques** (prélèvements, e-mails, transferts aux propriétaires, rapprochement Stripe…) tournent en
  continu en ligne. Sur votre Mac, elles sont en pause : c'est normal.
- **Une seule instance** : n'augmentez pas le nombre d'instances dans Render sans m'en parler, les tâches automatiques
  tourneraient en double.
- La notice Google Cloud Run (`docs/MISE-EN-PRODUCTION.md`) reste une alternative.
