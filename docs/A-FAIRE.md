# Ce qu'il reste à faire pour un Haven opérationnel et professionnel

Liste établie le 6 novembre 2026, mise à jour le 17 novembre puis le 6 décembre (back-office livré), à partir d'une revue du code, de la configuration et de [la checklist de mise en ligne](AVANT-MISE-EN-LIGNE.md), qu'elle reprend et complète. Cocher au fur et à mesure.

Légende : **[Paul]** à faire par toi (comptes, contrats, décisions), **[Code]** développement, **[Test]** vérification à la main.

## 1. Bloquant avant toute mise en ligne

### Sécurité

- [x] **[Code] Interdire la création de réservation depuis le navigateur** dans `firestore.rules` (règle `bookings` → `allow create`). Aujourd'hui, un locataire vérifié peut écrire une réservation au prix de son choix (1 € par exemple), la payer, et réserver des dates déjà prises. Le site passe déjà par le serveur : rien ne casse.
- [x] **[Code] Resserrer les autres règles Firestore** (7 novembre) : profils privés lisibles seulement par leur titulaire et les administrateurs (les autres membres passent par une vue limitée du serveur) ; disponibilités, états des lieux et justificatifs écrits par le serveur seulement ; messages limités au locataire et au propriétaire d'une réservation ; note et nombre d'avis non modifiables par le propriétaire ; suppression d'annonce réservée aux administrateurs.
- [x] **[Code] Publier les règles Firestore** sur la base du projet (7 novembre, 00 h 13). Compilation validée par Firebase ; pages publiques vérifiées après publication. Les règles précédentes (29 septembre) restent disponibles pour un retour arrière.
- [ ] **[Test] Vérifier les pages connectées avec les nouvelles règles** : tableaux de bord, messagerie (nom et photo de l'autre personne), carte du propriétaire sur une fiche, modification d'annonce, blocage de dates.
- [x] **[Code] Faire revalider une annonce modifiée** : un propriétaire peut aujourd'hui changer photos, textes et prix d'une annonce validée sans nouveau contrôle.
- [ ] **[Paul] Activer la double authentification** sur les comptes Google/Firebase, Stripe, Resend, GitHub et l'hébergeur.
- [ ] **[Paul] Vérifier qui a accès** à Firebase, Stripe et Resend ; retirer les accès inutiles.
- [ ] **[Paul] Passer le dépôt GitHub en privé** (Settings › General › Danger Zone › Change visibility). Aucune clé n'y figure (vérifié le 16 novembre), mais tout le fonctionnement du site, les règles de sécurité et les documents juridiques en cours sont lisibles par n'importe qui.
- [ ] **[Paul] Ranger les secrets dans un gestionnaire de mots de passe** (fichier `.env`, accès Stripe, Resend, Firebase, Render, codes de secours de la double authentification) : aujourd'hui ils ne sont que sur le Mac.

### Environnements et mises en ligne

Constat du 17 novembre : le développement local travaille sur la vraie base Firebase (voir `MISE-EN-PRODUCTION.md`), chaque envoi sur `main` pourra partir directement en ligne une fois Render branché, et les tests (362) ne tournent que si on pense à les lancer, alors que le code est modifié depuis plusieurs outils (Codex, Claude Code, claude.ai).

- [ ] **[Paul + Code] Séparer développement et production** avant l'ouverture : un second projet Firebase (par exemple « haven-dev ») pour le Mac, avec ses propres comptes et données de démonstration ; la base actuelle devient celle de la production, utilisée seulement par Render. Sinon un essai ou un script lancé en local touche les vrais locataires, paiements et pièces d'identité. **Code prêt le 9 décembre** (`HAVEN_FIREBASE=dev`, voir `docs/DEVELOPPEMENT-PRODUCTION.md`) : reste à créer le projet `haven-dev`.
- [x] **[Code] Mettre la configuration Firebase dans le dépôt** : `firebase.json`, `firestore.indexes.json` (exporter les index existants avec `firebase firestore:indexes`), `firestore.rules`, puis `storage.rules`, publiés par une commande. Indispensable pour recréer un projet identique (développement, ou reprise après incident) : sans les index, certaines recherches échouent dans une base neuve. **Fait le 9 décembre** : `firebase.json`, `firestore.indexes.json` (aucun index composite sur « haven » ; export par `node --env-file=.env scripts/firestore-migrate.mjs indexes`). `storage.rules` viendra avec Storage.
- [x] **[Code] Vérification automatique sur GitHub** : une action GitHub qui lance `npm run check` (types, tests, compilation) à chaque envoi, avec le résultat visible sur GitHub. Gratuit pour ce volume. **Fait le 9 décembre** : `.github/workflows/check.yml` (sans aucun secret).
- [ ] **[Code] Une branche réservée à la production** : Render ne déploie que la branche `production` ; le travail se fait sur `main` et passe en production seulement quand la vérification automatique est verte et que le parcours principal a été essayé. Documenter la marche à suivre pour Paul (comment publier, comment revenir à la version précédente sur Render). Configuré dans `render.yaml` et expliqué dans la notice ; la branche sera créée au premier déploiement.

### Hébergement

- [x] **[Paul] Choisir l'hébergeur** : **Render** (décision du 16 novembre, remplace Cloud Run choisi le 11). Raison : le serveur doit rester allumé en continu (prélèvements, expirations, mails, rapprochement Stripe), et une instance Cloud Run toujours active coûte environ 47 $/mois (simulateur Google, Paris, 1 vCPU, 1 Gio), contre 7 $/mois chez Render (0,5 processeur, 512 Mo, espace Hobby gratuit). Mémoire mesurée le 16 novembre en mode production : 165-180 Mo en fonctionnement, 235-255 Mo au démarrage, donc 512 Mo suffisent. Passer à l'instance 2 Go (25 $/mois) seulement si besoin. Vercel écarté : il ne garde pas de serveur allumé. **Firebase est conservé** pour les comptes et les données (décision du 16 novembre).
- [x] **[Code] Ajouter le démarrage de production** : `npm start`, `Dockerfile`, vérification des réglages au démarrage. Notice Cloud Run dans `docs/MISE-EN-PRODUCTION.md`, à adapter à Render (tâche suivante).
- [x] **[Code] Préparer le déploiement sur Render** : fichier `render.yaml` (service web Node, une seule instance toujours active, `npm ci && npm run build` puis `npm start`, `TZ=Europe/Paris`, région Frankfurt, en Europe comme la base), contrôle de santé sur `/api/health`, et nouvelle notice pas à pas `docs/MISE-EN-PRODUCTION-RENDER.md` écrite pour Paul (non développeur). Point clé : Render n'est pas chez Google, il n'y a donc pas d'identifiants automatiques. Firebase Admin doit lire une clé de compte de service déposée comme « Secret File » Render (par exemple `/etc/secrets/firebase-admin.json`, pointée par `GOOGLE_APPLICATION_CREDENTIALS`). Vérifier que Firestore, Firebase Auth et la sauvegarde fonctionnent avec cette clé, et que `trust proxy` reste correct derrière le proxy de Render. Garder la notice Cloud Run comme alternative. **Fait le 9 décembre** : `render.yaml` (Docker, Francfort, une instance, branche `production`, `/api/health`) et `docs/MISE-EN-PRODUCTION-RENDER.md`.
- [ ] **[Paul] Créer la clé Firebase pour Render** : console Firebase › Paramètres du projet › Comptes de service › Générer une nouvelle clé privée. La déposer directement dans Render (Secret File), jamais dans Git ni dans une conversation, puis supprimer le fichier téléchargé.
- [ ] **[Paul] Déployer sur Render** en suivant la nouvelle notice.
- [ ] **[Paul] Acheter et relier le nom de domaine** en HTTPS.
- [ ] **[Code] Renseigner `APP_ORIGIN`** avec l'adresse publique et vérifier tous les liens des e-mails.
- [ ] **[Paul] Saisir les secrets de production** chez l'hébergeur (jamais dans Git ni dans une conversation).
- [x] **[Code] Préparer la sauvegarde automatique de Firestore** : `scripts/firestore-backup.mjs` (`status`, `enable` : chaque jour gardée 14 jours et chaque dimanche gardée 14 semaines, `restore-test` dans une base séparée, `drop-restore-test`).
- [x] **Sauvegardes activées** le 11 novembre (chaque jour, gardée 14 jours ; chaque dimanche, gardée 14 semaines).
- [ ] **[Test] Essayer une restauration** dès la première sauvegarde (`node scripts/firestore-backup.mjs restore-test`, puis `drop-restore-test`).

### Paiements Stripe

- [ ] **[Paul] Faire valider le compte Stripe et la plateforme Connect** en mode réel (informations de l'entreprise, compte bancaire de Haven).
- [ ] **[Paul] Créer les deux webhooks live** (paiements et Connect) avec leurs secrets. Événements nécessaires : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded` (récurrence), `refund.created`, `refund.updated`, `refund.failed`, `payment_intent.payment_failed` et `charge.dispute.created` (ajoutés avec le back-office, décembre), et ceux de Connect (comptes, transferts, virements).
- [ ] **[Paul] Remplacer les clés de test par les clés live** sur l'hébergement uniquement.
- [ ] **[Test] Faire un parcours complet en mode test** avec le paiement au nom du propriétaire (25 novembre) : activation des cartes chez un propriétaire test, paiement d'un séjour (15 % pour Haven), état des lieux d'entrée, virement manuel le lendemain, annulations à plus de 14 jours, de 14 à 8 jours et à moins de 8 jours, contestation (`4000 0000 0000 0259`), caution.
- [ ] **[Test] Conformité des conditions (25-26 novembre)** : séjour de plus de 90 nuits refusé, case de résidence principale, inscription d'un mineur refusée, réservation pour un occupant mineur et son espace séjour par lien, annonce à une chambre refusée, statut fiscal demandé après le premier paiement.
- [ ] **[Test] Tester la récurrence en mode test** : série réservée, carte enregistrée, séjour prélevé juste après (arrivée à moins d'un mois), carte refusée (`4000 0000 0000 0341`), authentification demandée (`4000 0027 6000 3184`), relance, annulation après 5 jours.
- [ ] **[Test] Parcours du back-office en mode test Stripe** (décembre) : remboursement partiel, déplacement ou prolongation d'un séjour avec complément à payer, création d'une réservation à la main, code promo et parrainage appliqués au paiement, contrat PDF joint à la confirmation, caution collective. Vérifiés jusqu'ici par les tests et des lectures de la base, pas encore par un vrai paiement test.
- [ ] **[Test] Faire un premier paiement réel de faible montant**, puis le rembourser.
- [x] **[Code] Calculer « aujourd'hui » à l'heure de Paris pour les annulations** (22 novembre : `parisDateKey` dans `services/stay.ts`, utilisé pour l'annulation, la caution, la date de naissance et la suppression de compte ; les jours avant l'arrivée sont aussi comptés sans erreur au passage à l'heure d'été) : `getCancellationTerms` (`services/cancellationPolicy.ts`) prend par défaut la date UTC (`toISOString().slice(0, 10)`). Entre minuit et 1 h (2 h en été), la veille est utilisée : un jour de plus avant l'arrivée, donc parfois le mauvais palier de remboursement (100 %, 50 % ou 0 %). Ajouter une fonction commune « date du jour à Paris » (`Intl.DateTimeFormat` avec `timeZone: 'Europe/Paris'`), l'utiliser ici, côté serveur comme navigateur, avec un test à 00 h 30 ; vérifier au passage `services/profileVerification.ts` et `server.ts` (ligne de `today` vers la suppression de compte). Les autres calculs de dates utilisent déjà midi UTC et sont corrects.

### E-mails Resend

- [ ] **[Paul] Ajouter un domaine Haven dans Resend** et valider les enregistrements DNS (SPF, DKIM, DMARC).
- [ ] **[Paul] Choisir les adresses** d'expédition (`EMAIL_FROM`) et de réponse (`EMAIL_REPLY_TO`). L'expéditeur actuel `onboarding@resend.dev` ne délivre qu'à ton adresse.
- [x] **[Code] Créer les modèles Resend des quatre mails de récurrence** (série confirmée, rappel de prélèvement, prélèvement échoué, séjour annulé faute de paiement). Ils utilisent pour l'instant la mise en page Haven du code.
- [ ] **[Test] Tester la confirmation d'adresse e-mail** avec un compte non confirmé, et une vraie réinitialisation de mot de passe sur un compte de test.
- [ ] **[Test] Vérifier un séjour de bout en bout** : confirmation et justificatif PDF, consignes à 72 h (ou dès confirmation si tardive), entrée enregistrée, rappel de départ, départ enregistré, invitation à laisser un avis.
- [ ] **[Test] Vérifier les décisions sur le dossier** (validé, à corriger) et l'annulation avec son remboursement.
- [ ] **[Code] Configurer la suppression automatique (TTL)** de `auth_mail_limits` sur `expiresAt`. Décrite dans `firestore.indexes.json` ; à appliquer sur Firebase avec votre accord.

### Juridique

- [x] **[Paul] Mettre à jour les conditions générales de réservation** (brouillon rédigé le 12 nov. dans `docs/juridique/`, à valider avec le juriste) : réservation récurrente, enregistrement de la carte, prélèvements automatiques un mois avant chaque arrivée, délai de 5 jours en cas d'échec, annulation séjour par séjour, séjours courts entre deux locations.
- [x] **[Code] Faire accepter explicitement le prélèvement automatique** au moment de réserver une série (case obligatoire ; texte, version et date conservés avec la série, 11 novembre).
- [ ] **[Paul] Faire relire par un juriste** : conditions générales (locataires et propriétaires), accord tripartite, mentions légales, politique de confidentialité.
- [x] **[Code] Brouillons de la politique de confidentialité et des mentions légales** (11 nov.) : `docs/juridique/`, rédigés d'après le fonctionnement réel du site.
- [x] **[Code] Jeu juridique complet rédigé** (12 nov.) dans `docs/juridique/` : conditions générales d'utilisation, conditions de réservation, conditions propriétaires, cahier des charges révisé, confidentialité, mentions légales. Vérification et publication : `node scripts/legal-documents.mjs check | preview | publish` (la publication est refusée tant qu'il reste des crochets à compléter).
- [ ] **[Paul] Trancher avec le juriste** les points encadrés « À valider » : qualification du contrat (location meublée, bail mobilité), loi Hoguet, mandat d'encaissement, TVA sur les frais de service, taxe de séjour, obligations DSA, pénalités d'annulation du propriétaire.
- [x] **[Paul] Décider** de la part reversée au propriétaire en cas d'annulation tardive du locataire : avec le paiement au nom du propriétaire (25 novembre), il conserve la part non remboursée.
- [x] **[Code] Faire accepter les nouvelles versions des documents** (lot 7, 5 décembre) : une version « importante » doit être acceptée avant de réserver ou de publier (`components/LegalUpdateGate.tsx`), une version « mineure » est seulement signalée ; publication par `node scripts/legal-documents.mjs publish --resume "…"` ou `--mineur`. Contrat figé en PDF à chaque réservation payée, joint à la confirmation.
- [x] **[Code] Faire accepter les Conditions propriétaires** à la publication d'une annonce, et le lien vers la politique de confidentialité à l'inscription, une fois publiées. **Fait le 9 décembre** : acceptation enregistrée à la publication d’une annonce, lien vers la politique de confidentialité à l’inscription dès sa publication.
- [x] **[Code] Statut particulier ou professionnel du propriétaire** (affiché aux locataires) et collecte des informations fiscales DAC7, demandées après la première réservation payée (26 novembre).
- [x] **[Code] Déclaration DAC7 annuelle** (lot 7) : export par propriétaire et par trimestre, relevé envoyé à chaque propriétaire (Légal et conformité › DAC7).
- [ ] **[Paul + comptable] DAC7** : confirmer le trimestre retenu (celui du paiement aujourd'hui), puis **[Code]** ajouter l'IBAN et le numéro de TVA si le comptable le demande. Première déclaration avant le 31 janvier suivant l'ouverture.
- [ ] **[Paul] Compléter ces brouillons** (société, SIREN, adresses, médiateur, région Firebase), les faire valider, puis les publier dans le back office (onglet Légal) ; **[Code]** ajouter alors le lien vers la politique sur l'inscription et en pied de page.
- [ ] **[Paul] RGPD** : registre des traitements, durées de conservation à arbitrer (propositions dans le brouillon), contrats de sous-traitance (Firebase, Stripe, Resend, hébergeur).
- [x] **[Code] Durées de conservation** (lot 7) : règles du brouillon de politique de confidentialité, d'abord simulées (ce qui serait supprimé), puis activables par un administrateur Principal.
- [ ] **[Paul] Activer la suppression automatique** une fois les durées validées par le juriste (aujourd'hui en simulation seulement).
- [x] **[Code] Polices servies par le site** (11 nov.) : plus aucune adresse IP de visiteur envoyée à Google Fonts.
- [x] **[Code] Page Cookies fidèle** (11 nov.) : liste réelle de ce qui est stocké, refus de la mesure d'audience en un clic, « Do Not Track » respecté.
- [ ] **[Code] Bandeau cookies conforme** (refus aussi simple que l'acceptation) **seulement** si des cookies non essentiels sont ajoutés un jour ; inutile aujourd'hui.
- [ ] **[Paul] Statut et fiscalité de Haven** : TVA sur les frais de service, factures aux locataires, obligations de déclaration des revenus des propriétaires par la plateforme.
- [ ] **[Paul + comptable] Régime de TVA** : tant qu'il n'est pas fixé, le back-office ne produit **aucune facture numérotée** (Finances › Factures prépare seulement les éléments). À trancher avant l'ouverture.
- [ ] **[Paul] Conditions de réservation : ajouter la règle de la caution collective** (dégât commun partagé entre les locataires présents, lot 6) ; le mail correspondant n'y fait pas encore référence.
- [ ] **[Paul] Page Aide : corriger « pas de durée maximale »** (Paramètres › Aide) : le site limite un séjour à 90 nuits.

### Fichiers et photos : passer sur Firebase Storage

Constat du 16 novembre : il n'y a aucun stockage de fichiers. Photos et documents sont compressés puis rangés en base64 **à l'intérieur** des fiches Firestore (photos d'annonce 960 px et 45 Ko maximum par `services/images.ts`, justificatifs 600 Ko maximum par `services/verificationDocument.ts`). Conséquences : une fiche Firestore ne peut pas dépasser 1 Mio (le verso de la pièce d'identité a déjà dû être déplacé dans `identity_documents` pour cette raison ; pièce d'identité + justificatif de revenus sur le même profil dépassent la limite) ; les photos d'état des lieux (`components/InventoryModal.tsx`, une fiche `inventory` par état des lieux) sont plafonnées à 5 par espace et 45 Ko pour tenir sous cette limite, trop peu pour prouver un dégât en cas de litige sur la caution ; la recherche télécharge les photos de toutes les annonces ; la qualité des photos est faible pour un site premium. Principe retenu : les fichiers vont dans Firebase Storage (même projet), Firestore ne garde que leur chemin.

- [x] **[Paul] Activer Firebase Storage** (15 déc., fait par Claude à la demande de Paul) : espace créé à Londres, puis remplacé le soir même par `project-aa63fa4d-03cd-432f-b14-paris` (Paris, europe-west9) lors de la bascule complète vers Paris.
- [x] **[Code] Règles `storage.rules`, refus par défaut** (15 déc.) : tout est refusé par le SDK Firebase ; les photos d'annonces passent par le serveur (`/api/listing-photos`) et s'affichent par leur lien à jeton. Publiées sur le projet (`firebase.json` › `storage`). À compléter quand les documents privés passeront dans Storage.
- [x] **[Code] Bascule de toutes les données à Paris** (15 déc.) : base `haven-paris` (europe-west9) et espace photos à Paris ; ancienne base `haven` et espace de Londres gardés intacts en secours.
- [ ] **[Paul] Supprimer les ressources de Londres** après quelques jours sans problème : base `haven`, espace `project-aa63fa4d-03cd-432f-b14.firebasestorage.app`, et les deux anciennes bases `ai-studio-…` si elles ne servent plus.
- [ ] **[Code] Photos de l'état des lieux** (à faire en premier) : l'état des lieux utilisé est `components/InventoryModal.tsx` (tableau de bord locataire), qui enregistre ses photos en base64 dans la fiche `inventory` via `/api/bookings/:bookingId/inventory`. Envoyer ces photos dans Storage, en qualité suffisante pour constater un dégât (environ 2000 px, 400 Ko), relever le plafond de 5 photos par espace, garder l'horodatage, et migrer les états des lieux existants. La page `pages/EntryInventory.tsx` (route `/inventory/in/:bookingId`) est une ancienne version : son bouton photo ne fait rien et aucun lien n'y mène ; vérifier puis la supprimer.
- [ ] **[Code] Pièces d'identité et justificatifs** : déplacer `idCard`, le verso (`identity_documents`), `proofOfAddress`, `proofOfOwnership`, `proofOfIncome` vers Storage ; le profil ne garde que le chemin et l'état de vérification. Lever la limite de 600 Ko (PDF jusqu'à 10 Mo). Script de migration des documents existants, à tester d'abord en lecture seule, puis suppression des anciennes valeurs base64. Vérifier l'affichage dans le back office (`pages/AdminDashboard.tsx`, aperçu des documents).
- [x] **[Code] Photos des annonces et des chambres** (15 déc.) : nouvelles photos envoyées dans Storage (`services/listingPhotos*.ts`, nommées d'après leur contenu, cache d'un an) ; les 10 annonces existantes migrées par `scripts/move-listing-photos.ts` (copie dans `listing_photo_backups`, `rollback` possible) : de 75–625 Ko à 3–4 Ko chacune, 56 photos, 695 Ko dans Storage (Paris). Reste éventuel : deux tailles (miniature / grande) et qualité relevée.
- [ ] **[Test] Parcours fichiers de bout en bout** : publier une annonce avec photos, déposer pièce d'identité recto verso et justificatif PDF, faire un état des lieux d'entrée et de sortie avec photos, vérifier l'accès refusé depuis un autre compte et depuis une fenêtre non connectée.

- [x] **[Code] Accepter les photos de téléphone dans les annonces** (22 novembre : jusqu'à 20 Mo, messages clairs pour une photo trop lourde ou illisible) (correction rapide, indépendante de Storage) : `prepareImageForStorage` refuse tout fichier de plus de 1,2 Mo (`MAX_IMAGE_UPLOAD_BYTES`, `services/images.ts`), appelé sans autre limite par `pages/PublishListing.tsx` et `pages/EditListing.tsx`. Une photo de téléphone pèse 3 à 8 Mo : la plupart sont refusées (« Impossible de préparer cette image »). L'image étant recompressée ensuite, accepter jusqu'à 20 Mo comme le font déjà les signalements, et afficher un message clair en cas d'échec.

### Données

- [ ] **[Code] Nettoyer la base avant l'ouverture** : réservations « Simulation », comptes, annonces et paiements de test.
- [ ] **[Paul] Corriger les photos en double** de l'annonce « Coloc Jeanne d'Arc ».

## 2. Important pour un site professionnel

### Sécurité technique

- [x] **[Code] Compiler Tailwind dans le projet** au lieu du CDN, puis **activer la politique de sécurité des contenus (CSP)** en production (7 novembre ; rendu identique vérifié sur 6 pages, aucune violation sur les pages publiques).
- [ ] **[Test] Vérifier la CSP sur les pages connectées** une fois en ligne : connexion Google, messagerie, paiement Stripe, publication d'annonce.
- [x] **[Code] Suivi des erreurs** (11 nov.) : erreurs imprévues du site et du serveur regroupées dans Surveillance (« Erreurs de l’application »), sans donnée personnelle ; en ligne, une alerte à l’équipe à la première apparition (10 par heure au plus).
- [x] **[Code] Boucle d'erreurs qui faisait tomber le serveur** (16 novembre) : sans accès à Firestore (clé expirée, panne), chaque erreur était enregistrée dans Firestore, ce qui en créait une nouvelle (240 000 en 50 s, 2 Go de mémoire, arrêt du serveur). Enregistrements d'erreurs et lignes de journal plafonnés à 20 par minute (`createRateGuard`, tests associés) ; serveur vérifié stable à 177 Mo dans la même situation.
- [x] **[Code] Réduire les lectures Firestore** (15 novembre) : disponibilités servies depuis une copie tenue à jour par le serveur, tâches périodiques ralenties et ciblées. Le quota gratuit (50 000 lectures/jour) avait été épuisé le 14 au soir.
- [x] **[Paul] Passer la base Firestore sur une formule payante** (fait le 30 novembre : nouvelle base « haven » restaurée depuis la sauvegarde du 29 au soir, sortie du « quota partagé d'IA » d'AI Studio, `scripts/firestore-migrate.mjs`) (paiement à l'usage) avant l'ouverture : la base actuelle est plafonnée au quota gratuit, même avec une carte bancaire ; à ce plafond, le site entier cesse de fonctionner jusqu'au lendemain 9 h. Le quota a de nouveau été épuisé le 29 novembre au soir (plus aucune connexion possible).
- [x] **[Paul] Fixer une alerte de budget** (un budget existe déjà sur le projet ; vérifier son montant) dans Google Cloud (Facturation › Budgets et alertes), par exemple 10 € par mois, une fois la formule payante activée, pour être prévenu en cas d'emballement des lectures.
- [ ] **[Code] Réduire encore les lectures Firestore** avant l'ouverture :
  - ne plus charger toutes les annonces à chaque visite, seulement celles de la ville recherchée ;
  - paginer les listes du back office (membres, réservations, paiements) au lieu de tout lire d'un coup ;
  - espacer fortement les tâches automatiques quand le site tourne sur le Mac (mode développement), qui lisent la base toutes les 30 à 60 secondes même sans visiteur ;
  - mesurer ensuite la consommation réelle sur une journée normale (console Firebase › Firestore › Utilisation).
- [ ] **[Code] Revoir les limites de requêtes** (connexion, paiement, signalements) une fois le trafic réel connu.
- [x] **[Code] Mettre à jour les dépendances** et lancer un audit de sécurité (`npm audit`) : 29 failles → 17, dont plus aucune critique ; React Router mis à jour, `showdown` (inutilisé) retiré.
- [ ] **[Code] Suivre la mise à jour de Firebase** : les 4 failles « élevées » restantes viennent de son module gRPC interne, sans correction compatible pour l'instant.

- [x] **[Code] Compresser ce que le serveur envoie** (22 novembre : module `compression`, vérifié en local, environ 5 fois moins lourd) : Express n'active aucune compression ; le code du site part en brut (environ 1 Mo pour la page d'accueil, environ 300 Ko une fois compressé). Ajouter le module `compression` (ou vérifier que Render compresse déjà) et contrôler l'en-tête `Content-Encoding` une fois en ligne.
- [x] **[Code] Suspendre les rafraîchissements quand l'onglet est caché** (22 novembre : `services/visiblePolling.ts`, appliqué aux virements, aux informations de réservation, à la surveillance du back office et à la confirmation d'e-mail) : `pages/OwnerDashboard.tsx` (virements), `components/ReservationInformation.tsx` et `components/OwnerPayoutSettings.tsx` interrogent le serveur toutes les 30 s même onglet en arrière-plan ; un onglet oublié une nuit = près de 3 000 appels. Reprendre le principe déjà utilisé dans `components/ReservationHousemates.tsx` (`document.visibilityState`), avec un rafraîchissement au retour sur l'onglet.
- [ ] **[Code] Back office : ne plus écouter tous les profils en direct** : `pages/AdminDashboard.tsx` écoute en temps réel toute la collection `users`, pièces d'identité et justificatifs compris, et toute la collection `bookings`. Le navigateur de l'administrateur télécharge tous les documents de tous les membres, et de nouveau à chaque changement. Charger une liste réduite (nom, rôle, statut) par le serveur, et les documents seulement à l'ouverture d'un dossier. Résolu en grande partie par le passage sur Storage. Même remarque, plus légère, pour `contexts/AuthContext.tsx` qui écoute le profil complet de chaque membre connecté (ses propres documents compris) sur toutes les pages.
- [ ] **[Code] Une lecture Firestore de moins par appel** : `requireAuth` (`server.ts`) relit le profil complet du membre à chaque requête authentifiée pour vérifier qu'il n'est pas banni. Avec les rafraîchissements toutes les 30 s, cela fait autant de lectures que d'appels, profil et documents compris. Garder le statut en mémoire une minute environ (vidé lors d'un bannissement), ou utiliser une « custom claim » Firebase.
- [ ] **[Code] Ne plus compiler le serveur à chaque démarrage** (confort) : la production lance `server.ts` via `tsx`, qui traduit le TypeScript à chaque démarrage (pic de mémoire d'environ 250 Mo, redémarrage plus lent). Le compiler une fois lors du déploiement.

### Disponibilité

- [ ] **[Code] Vérifier les tâches automatiques pendant un déploiement** : pendant une mise à jour sans interruption, Render fait tourner brièvement l'ancienne et la nouvelle version ensemble ; les tâches de fond (prélèvements, transferts, expirations, e-mails) peuvent alors s'exécuter deux fois. Les e-mails sont protégés (verrou en transaction et clé d'idempotence) ; vérifier de même transferts aux propriétaires, échéances récurrentes et expirations, ou désactiver le chevauchement dans la configuration Render.
- [ ] **[Paul] Être prévenu si le site tombe** : Render redémarre seul un serveur arrêté, mais ne prévient pas forcément. Créer une surveillance gratuite (type UptimeRobot) sur `https://<domaine>/api/health`, avec alerte par e-mail ou SMS.

### Mesure d'audience

- [x] **[Code] Mesure d'audience maison** (11 nov.) : onglet Audience du back office, anonyme et sans cookie (exemption CNIL).

### Performance

- [x] **[Code] Découper le fichier principal** (11 nov.) : animations de l’accueil en CSS (−120 Ko), Firebase et React dans des fichiers séparés mis en cache, données de démonstration chargées à la demande.
- [ ] **[Code] Ne plus charger tout le catalogue à l'ouverture du site** : `ListingProvider` (`contexts/ListingContext.tsx`) enveloppe toute l'application dans `App.tsx` et lit toutes les annonces, photos comprises, dès la première page, accueil compris. Chaque visite coûte autant de lectures Firestore que d'annonces et le poids grandit avec le catalogue (environ 400 Ko par annonce de 4 chambres tant que les photos sont en base64). Ne charger les annonces que sur les pages qui en ont besoin, et seulement celles nécessaires (tâche suivante).
- [ ] **[Code] Ne charger que le nécessaire dans la recherche** (après le passage des photos sur Storage) : aujourd'hui `services/api.ts` (`getAll`) lit toute la collection `listings`, photos comprises, puis trie dans le navigateur. Filtrer par ville côté base, charger les résultats par paquets d'environ 12 (suite au défilement), n'afficher que la miniature sur les cartes, les autres photos seulement à l'ouverture ou au balayage du carrousel, images en `loading="lazy"`. Vérifier que la recherche récurrente et les filtres donnent les mêmes résultats qu'avant.
- [x] **[Code] Optimiser les images** (11 nov.) : photo d’accueil en AVIF (79 Ko au lieu de 400 Ko, 42 Ko sur téléphone), logo allégé (34 Ko au lieu de 117 Ko, aussi dans les PDF), photos des annonces en WebP quand le navigateur le permet.

### Parcours locataire

- [ ] **[Code] Recherche par adresse complète** (aujourd'hui, seulement par ville).
- [ ] **[Code] Page « Mon séjour »** qui regroupe consignes, état des lieux, messages et paiements.
- [ ] **[Code] Historique des paiements d'une série** et remplacement de la carte sans payer un séjour.
- [ ] **[Code] Modification des dates par le locataire lui-même** (depuis le lot 3, l'équipe Haven peut déplacer ou prolonger un séjour dans le back-office ; le locataire doit encore passer par le support).
- [x] **Caution** (13 novembre) : carte gardée par Stripe, rien de bloqué ni débité ; le propriétaire déclare une dégradation dans les 7 jours suivant le départ, le locataire répond, Haven décide dans Finances › Cautions et prélève au plus 300 €, reversés au propriétaire (`services/damageDeposit*.ts`, `components/DamageClaims.tsx`, `AdminDamageClaims.tsx`). Montant modifiable dans `DAMAGE_DEPOSIT_POLICY`.
- [x] **[Code] Mails de la caution** : prévenir le locataire d'une déclaration (pour qu'il réponde), les deux parties de la décision, et l'équipe d'une nouvelle déclaration. Aujourd'hui, c'est visible dans les espaces et le back office seulement.
- [ ] **[Test] Tester la caution en mode test** : réservation, carte gardée, déclaration, réponse, prélèvement, versement au propriétaire, carte refusée (`4000 0000 0000 0341`).
- [ ] **[Paul] Faire valider la caution par le juriste** (bail mobilité, mandat d'encaissement) et mentionner la conservation de la carte dans la politique de confidentialité.
- [ ] **[Code] Photos des chambres en plein écran** (un clic sélectionne la chambre aujourd'hui).

### Parcours propriétaire

- [x] **[Code] Mails au propriétaire** : nouvelle réservation, série récurrente, annulation, signalement, virement effectué (modèles Resend 16 à 20, 10 novembre ; exemple de test envoyé).
- [x] **[Code] Bloquer des dates en quelques clics** pour tout le logement ou une chambre (onglet Disponibilités de la modification d'annonce, 7 novembre).
- [x] **[Code] Limiter l'annulation par le propriétaire** à 30 jours avant l'arrivée minimum, locataire remboursé à 100 % (7 novembre).
- [ ] **[Code] Calendrier d'occupation par chambre** pour voir d'un coup d'œil les séjours et les trous.
- [ ] **[Code] Relevés mensuels et factures** téléchargeables pour sa comptabilité.
- [x] **[Code] Gérer la perte des versements Stripe en cours de série** (11 nov.) : le locataire est prélevé normalement, le versement du propriétaire attend son compte complet et l’équipe Haven reçoit une alerte.
- [ ] **[Paul] Décider d'une remise** pour la récurrence ou les séjours courts entre deux locations.

### Langues

- [x] **[Code] Masquer le sélecteur de langue** (anglais, espagnol) tant que les pages ne sont pas traduites : la plupart des pages, dont toutes celles réécrites en novembre, sont uniquement en français. **Fait le 9 décembre** : `LANGUAGE_CHOICE_ENABLED` dans `contexts/LanguageContext.tsx` ; le site reste en français.
- [ ] **[Code] Traduire le site** en anglais si une clientèle internationale est visée (étudiants en échange), puis réafficher le sélecteur.

### Comptes et connexion

- [ ] **[Code] Connexion avec Google** (une documentation existe dans `docs/GOOGLE-SIGN-IN.md`).
- [x] **[Code] Double authentification pour les administrateurs** (2 décembre) : code d'application obligatoire pour le back-office, rôles Principal, Opérations, Finances, Contenu, Lecture seule.
- [x] **[Code] Export et effacement des données d'un membre** depuis le back office (fiche du membre : export JSON, anonymisation avec conservation des données comptables, refusée s'il reste un séjour à venir ou une annonce en ligne, 11 novembre).
- [x] **[Code] Export et suppression du compte par le membre lui-même** (11 nov.) : « Mon compte › Mes données personnelles » ; suppression avec connexion récente, justificatifs effacés, données comptables conservées sans nom.

### Signalements et incidents

- [ ] **[Test] Envoyer un vrai signalement** d'annonce et d'incident de séjour, puis suivre son traitement jusqu'au back office.
- [x] **[Code] Prévenir le propriétaire par mail** à chaque nouveau signalement.
- [x] **[Code] Prévenir l'équipe Haven par mail** de chaque nouveau signalement d'annonce, problème de séjour transmis et demande d'intervention (modèle Resend 21, 11 novembre).
- [ ] **[Paul] Choisir l'adresse de l'équipe Haven** (`HAVEN_TEAM_EMAIL`) ; en attendant, les alertes partent vers l'adresse de réponse ou ton adresse de test Resend.
- [x] **[Paul] Définir les délais de réponse** (lot 5, 4 décembre) : 1 h pour une urgence, 12 h pour un problème de séjour, 24 h sinon ; suivis dans le Support du back-office.

### Back office

- [x] **[Code] Annuler une réservation à la place du propriétaire** depuis le back office (onglet Réservations : jusqu'au jour d'arrivée, remboursement intégral, motif obligatoire, mails et journal d'administration, 11 novembre).
- [x] **[Code] Alertes pour l'équipe Haven** : mail après 3 échecs de suite d'une tâche automatique (modèle Resend 22) ; signalements transmis (modèle 21).
- [x] **[Code] Onglet Finances** : résumé du mois et export CSV pour la comptabilité, remboursement sans annulation (pris d'abord sur la commission Haven), blocage et déblocage d'un versement, transfert relancé après vérification, échéances des séries prélevées tout de suite ou reportées (11 novembre).
- [x] **[Code] Tableau des séries récurrentes et des échéances**, avec remboursement ou nouvelle tentative de prélèvement à la main (onglet Finances).
- [x] **[Code] Suivi des mails envoyés** (onglet Surveillance : statut, destinataire, erreur, renvoi). Les rebonds signalés par Resend restent à intégrer.
- [ ] **[Paul] Rédiger les procédures internes** : litige, dégradation, annulation par le propriétaire, fraude.
- [x] **[Code] Fiche 360° d'un membre** (chiffres, chronologie complète, notes internes de l'équipe) et **modération** (suspendre ou corriger une annonce, masquer un avis avec recalcul de la note, déplacer un séjour à nombre de nuits égal), **indicateurs clés** dans Stats (11 novembre).
- [x] **[Code] Back-office, cahier des charges du 2 décembre (8 lots, livrés du 2 au 6 décembre)** :
  - lot 1 sécurité : rôles, second facteur, pièces d'identité à part avec journal des consultations, sessions révoquées ;
  - lot 2 : accueil « À traiter » et cloche de notifications (les incidents restent visibles sans notification : ils appartiennent au propriétaire tant qu'ils ne deviennent pas un signalement) ;
  - lot 3 réservations : calendrier avec recherche de logement, déplacement, prolongation, création à la main, remboursement partiel, historique des changements ;
  - lot 4 finances : opérations (paiements, échéances, virements, cautions) et comptabilité (le mois, registre, rapprochement Stripe, factures en préparation, DAC7), marges dans Statistiques ;
  - lot 5 support : dossiers uniques (signalements, contacts, fraude, sanctions, alertes), délais de réponse, pièces jointes, conversations au style messagerie, « Mes demandes » côté membre ;
  - lot 6 colocation : dossier d'annonce, conseil de prix, corrections demandées par mail, avertissements et sanctions graduées, caution collective ;
  - lot 7 légal et conformité : versions des documents, contrat PDF, durées de conservation, DAC7 ;
  - lot 8 : règles commerciales datées (chaque réservation garde les siennes), codes promo et parrainage, villes ouvertes et liste d'attente « Prévenez-moi », bandeau du site, aide modifiable, statistiques par période ;
  - simplifications du 5-6 décembre : menu en 5 groupes et sous-onglets, un seul interrupteur « données de test », erreurs expliquées en français, visionneuse de photos sobre.
- [ ] **[Code] Rebonds des mails signalés par Resend** (adresse invalide, boîte pleine) dans Surveillance.
- [ ] **[Test] Fiche d'un membre** dans le back-office : actions, avertissements, sanctions, export et effacement, sur un compte de test.
- [ ] **[Code] Aperçu des mails transactionnels** depuis le back-office (voir un modèle avec des données d'exemple sans l'envoyer).

### Automatisations

- [ ] **[Test] Vérifier que chaque tâche automatique tourne en production** : prélèvements, expirations, mails, transferts après arrivée, rapprochement Stripe, clôture des avis.
- [x] **[Code] Tableau de santé** de ces tâches (onglet Surveillance : dernière réussite, échecs, retard).

## 3. Finitions

### Textes

- [x] **Vouvoiement sur tout le site** (12 nov.) : accueil, recherche et guide de la récurrence convertis.
- [x] **[Code] Corriger les majuscules et accents irréguliers** (11 nov.).
- [x] **[Code] Retirer les codes techniques des messages** (11 nov.) : gardés en interne pour le classement des erreurs, jamais affichés.
- [x] **[Code] Pages annexes réécrites** (12 nov.) d'après le fonctionnement réel : FAQ, centre d'aide, comment ça marche, devenir propriétaire, confiance et sécurité, partenaires (fausses statistiques et coordonnées inventées retirées, formulaire réellement envoyé).
- [ ] **[Paul] Faire relire tous les textes** par une personne extérieure.

### Images et identité

- [ ] **[Paul] Logo et favicon définitifs**, images d'accueil professionnelles (droits d'utilisation vérifiés).
- [ ] **[Paul] Photos de qualité** pour les premières annonces.

### Référencement et partage

- [ ] **[Code] Adresses sans `#`** (meilleur référencement Google).
- [x] **[Code] Articles et référencement** (13 nov.) : pages `/articles` rendues par le serveur (titre, description, adresse canonique, Open Graph, données structurées, fil d’Ariane), `sitemap.xml`, `robots.txt`, flux RSS ; rédaction sans code dans le back office (onglet Articles) avec aperçu Google et contrôle du référencement.
- [ ] **[Paul] Déclarer le plan du site** (`/sitemap.xml`) dans Google Search Console une fois le domaine en ligne, et renseigner `APP_ORIGIN` avec l’adresse définitive (adresses canoniques).
- [ ] **[Code] Description du site et aperçus de partage** (Open Graph) pour les pages de l’application elle-même.
- [ ] **[Paul] Créer la fiche Google Search Console** une fois le domaine en ligne.

### Vérifications à la main, sur téléphone et ordinateur

- [ ] **[Test] Pages connectées** : tableaux de bord, compte, messagerie, paiement, publication d'annonce.
- [ ] **[Test] Fenêtre des conditions générales** dans le parcours de réservation.
- [ ] **[Test] Partage d'une annonce** sur téléphone en HTTPS (partage natif).
- [ ] **[Test] Fiche propriétaire** visible par un visiteur connecté.
- [ ] **[Test] Séjours courts entre deux locations** : recherche, fiche, réservation (règle en place et testée par le code depuis le 6 novembre).
- [ ] **[Test] Nouveaux tableaux de bord** propriétaire et locataire, et onglet Signalements.
- [ ] **[Test] Navigateurs** : Safari iPhone, Chrome Android, Chrome, Safari et Firefox sur ordinateur.

## 4. Après la mise en ligne : application iPhone et Android

Choix retenu (11 nov.) : **Capacitor**, qui emballe le site mobile actuel (même code) dans une vraie application. Hébergement prévu : domaine chez **Gandi**, serveur sur **Google Cloud Run**.

- [ ] **[Paul] Comptes développeur** : Apple Developer (99 $/an, au nom de l'entreprise) et Google Play Console (25 $ une fois).
- [ ] **[Code] Projet Capacitor** iOS et Android branché sur le serveur en ligne.
- [ ] **[Code] Retour dans l'application après le paiement Stripe** (lien profond) et connexion Google native.
- [ ] **[Code] « Se connecter avec Apple »**, exigé par Apple dès qu'une connexion Google existe.
- [x] **[Code] Suppression du compte par le membre lui-même**, exigée par Apple (fait le 11 nov., « Mon compte »).
- [ ] **[Code] Notifications push** (confirmation, prélèvement à venir, arrivée) et appareil photo natif pour les états des lieux.
- [ ] **[Paul] Fiches des boutiques** : icône, captures, description, politique de confidentialité, compte de démonstration pour la validation Apple.

## 5. Pour faire grandir le site

- [ ] **[Code] Pages par ville** (« Colocation à Lyon », « Colocation à Bordeaux »…), générées automatiquement à partir des annonces en ligne, rendues par le serveur comme les articles et ajoutées au plan du site : levier n°1 du référencement local.
- [x] **[Code] Alerte « Prévenez-moi »** (lot 8) : liste d'attente par ville, mail quand un logement correspondant se libère ; villes ouvertes gérées dans le back-office.
- [ ] **[Code] Avis des locataires sur l'accueil**, dès les premiers séjours, pour rassurer les nouveaux visiteurs.
- [x] **[Code] Parrainage et codes promo** (lot 8) : code personnel dans « Mon compte », remise prise sur les frais Haven, suivi dans le back-office (Croissance).
- [x] **[Code] Espace parrainage et espace apporteur** (17 déc.) : pages `/parrainage` et `/apporteur` (pied de page), codes et suivi dans « Mon compte », code saisi à l'inscription ou par lien d'invitation, réduction du filleul à la réservation, récompense du parrain après l'arrivée du filleul (valable 12 mois), part des frais Haven pour l'apporteur pendant une durée figée au rattachement, onglet admin « Parrainage et apporteurs » (campagnes, taux et durée, rattachement manuel, relevés à payer, codes bloqués). `services/sponsorship*.ts`.
- [ ] **[Paul] Parrainage et apporteurs** : régler la première campagne et la rémunération des apporteurs (par défaut 20 € / 20 € et 10 % pendant 12 mois) ; faire valider par le comptable le traitement des sommes versées aux apporteurs (particuliers et professionnels) ; tester un parcours complet en mode test Stripe.
- [ ] **[Code] Découper les fichiers géants, au fil de l'eau** : `server.ts` (2 700 lignes) et `pages/AdminDashboard.tsx` (2 300 lignes) concentrent une grande partie du site ; plus ils grossissent, plus chaque modification risque d'en casser une autre, y compris pour les assistants de code. Pas avant l'ouverture : à chaque évolution d'un domaine (paiements, e-mails, back office…), le sortir dans son propre fichier, tests compris.
- [ ] **[Paul] Écrire les premiers articles** (au moins 600 mots, deux ou trois intertitres, un mot-clé précis dans le titre) depuis l'onglet Articles du back office.

## Références

[Checklist de mise en ligne](AVANT-MISE-EN-LIGNE.md) · [Paiement](PAYMENTS.md) · [E-mails](EMAILS.md) · [Modèles Resend](resend-templates/README.md)

## Finances (refonte du 9 décembre)

- [x] Quatre rubriques : Vue d'ensemble, Transactions, Comptabilité, Fiscalité ; fiche financière par réservation.
- [ ] Faire valider par l'expert-comptable : « Revenus des séjours commencés » (frais Haven datés de l'arrivée), trimestre DAC7, régime de TVA (HT/TTC).
- [ ] Lancer un premier rapprochement Stripe (Comptabilité › Rapprochement Stripe) pour connaître les frais Stripe des paiements.

## Statistiques (refonte du 9 décembre)

- [x] Quatre rubriques : Vue d'ensemble, Offre et occupation (villes et demande, performance par logement, occupation à venir, prévisions et marges), Locataires et réservations, Audience et acquisition. « Villes et demande » déplacé depuis Croissance.
- [ ] Décider s'il faut enregistrer la date de première mise en ligne de chaque annonce (aujourd'hui seule la dernière validation est connue, ce qui limite l'historique d'occupation).
- [ ] Faire valider par l'expert-comptable la règle « Revenus des séjours commencés » (commune avec Finances).

## Croissance retirée du menu (9 décembre)

- [x] Codes promo dans Paramètres › Codes promo ; villes dans Statistiques › Offre et occupation ; Prospection et Campagnes retirées (écrans et routes serveur, réponse « 410 »). Collections `prospects` et `campaigns` conservées en base.
- [ ] Décider du sort de la relance automatique « réservation non payée » (e-mail marketing envoyé aux membres qui ont accepté les nouvelles de Haven) : conservée pour l'instant.
