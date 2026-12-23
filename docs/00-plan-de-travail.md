# Plan de travail — outil de réservation (v0.3.1, 23 décembre 2026)

Projet Mixed-Methods · pilote Les Oiseaux de Passage (titre de travail : Edgar).
Remplace la v0.2 du 25 novembre 2026 (document Word). Ce fichier fait foi : le code, les décisions et
les procédures vivent dans ce dépôt, pas dans les conversations.

## 1. Où on en est

L'outil tourne à Montréal (Google Cloud Run + Cloud SQL, projet `fifth-handbook-515310-b7`) :
https://reservation-291649968689.northamerica-northeast1.run.app

| Volet | État |
|---|---|
| Écran du personnel (`/staff`), réservations téléphone, walk-ins, arrivées | En ligne |
| Page client (`/reserver`), jusqu'à 10 personnes | En ligne, pas encore branchée sur le site (Spectra reste le bouton public) |
| Formulaire de groupes, salle privée du 552 (`/groupes`, 8 à 35 convives) | **En ligne**, branché sur le site (bouton « SALLE PRIVÉE ») |
| Version anglaise du formulaire (`/en/groupes`) | **En ligne depuis le 23 déc.**, branchée sur le site anglais (bouton « PRIVATE ROOM ») |
| Suite automatique d'une demande de groupe : courriel à l'équipe avec fiche PDF, ligne au Registre, Échanges, Journal | **En ligne** (courriel actif depuis le 23 déc.) |
| Événement d'agenda automatique (agenda du 552) | Codé, **pas activé** (autorisation Workspace à ajouter) |
| Dossier Drive automatique par demande (fiche, échanges, T&C, estimé, « old » ; jamais de menu) | Codé (PR #22) ; Drive partagé « Groupes 552 » **créé le 23 déc.** ; reste à activer (API Drive, `GROUP_JOBS`) |
| Niveaux : demandé → réservé → confirmé → annulé ; agenda annulé supprimé après 7 jours | Codé (PR #22) ; planificateur aux 10 minutes à créer |
| Déploiement automatique après chaque fusion (GitHub → Cloud Run, sans clé) | **En ligne depuis le 22 déc.** |
| Adresse `reserver.lesoiseaux.ca` | En attente de la bascule DNS (section 4) |

## 2. Fait depuis la v0.2 (décembre 2026)

| PR | Quoi |
|---|---|
| #8–#12 | Formulaire de groupes 8–35, trois consentements, file de tâches avec relances et alertes, fiche PDF, Registre / Échanges / Journal, agenda selon le statut |
| #15 | Retrait de la formule « Cocktail dînatoire (bouchées) » du formulaire, à la demande du chef Guillaume (les demandes déjà reçues restent lisibles) |
| #16, #17 | Déploiement automatique (Workload Identity Federation, limité à ce dépôt et à `main`), droits du compte de build, courriels vers info@, liens tel/mailto |
| #18 (intégrée ici) | Doc : courriels de groupes à info@lesoiseaux.ca **avec JF en copie** (sinon Gmail les classe seulement dans « Envoyés ») |
| #19 | Version anglaise du formulaire, messages du serveur bilingues, « [EN] » dans l'objet du courriel à l'équipe |
| #13 | Fermée : première version anglaise, remplacée par #19 |
| #20 | Colonne **« Langue »** (AD) au Registre : FR, EN, et plus tard tout autre code ; ce plan v0.3 |
| #21 | Formule « Concert » retirée ; musiciens en option (cachet des artistes), distincte de la musique du groupe |
| #22 | Dossier Drive automatique, niveaux de confirmation, nettoyage de l'agenda, repas des musiciens ; tarif promo janvier-février (59 $, location offerte, clauses des T&C adaptées) ; plus aucun menu copié |

Hors code, faits avec JF :
- validation en deux étapes activée sur le compte Google de JF (exigée par Google Cloud depuis le 20 déc.) ;
- délégation Workspace `gmail.send` pour le compte de l'outil (client 113346679081292068171) ;
- redirections WordPress (extension Redirection, code 302) : `/groupes` et `/en/groupes` vers l'outil ;
- zone DNS `lesoiseaux.ca` préparée dans le compte Cloudflare de JF, identique à celle d'Olivier (CNAME du site vers `site.devweb.quebec`, `www`, courriel) ;
- demandes test retirées du Registre et des Échanges ;
- Drive partagé « Groupes 552 » : dossier des groupes déplacé (414 éléments, mêmes liens), compte de l'outil en gestionnaire de contenu ;
- 23 déc. : dossiers et offres en brouillon pour les deux demandes reçues par le formulaire (2027-01-21-HEN, 2027-01-30-BOI), pièces faites avec le code de la PR #22 ; concerts de Marc (28 janv., 25 févr.) reliés au dossier « Samedis Manouche ».

## 3. Règles en vigueur

- Le formulaire ne force aucun paiement et n'insiste pas sur l'apportez-votre-vin.
- Les demandes venant du formulaire sont ajoutées au Registre **par l'outil seulement**.
- Le courriel de chaque demande part à info@lesoiseaux.ca, JF en copie. Julian sera ajouté après validation.
- L'écran du personnel, la fiche PDF et le Registre restent en français ; la langue du client est indiquée (colonne « Langue », « [EN] » dans l'objet) pour qu'on lui réponde dans sa langue.
- Redirections du site en **302** (jamais 301), pour pouvoir changer la cible lors de la bascule.
- Rien n'est publié sur le site public ni envoyé à l'extérieur sans l'accord de JF.
- Règles des groupes ajoutées le 23 déc. (Mode d'emploi du Registre) : prix 2027 : table d'hôte 49 $, apportez votre vin 59 $ toute l'année, location 250 $ offerte en janvier et février ; le menu exact n'est jamais joint (inviter à consulter le menu actuel sur lesoiseaux.ca) ; verres de dégustation au tarif Vinum actuel, sous réserve du fournisseur ; musiciens ou artistes possibles avec frais supplémentaires ; concerts 2027 au rez-de-chaussée (554), un groupe au 552 le même soir est possible mais signalé à JF ; un seul dossier par organisateur de concerts.

## 4. Prochaines étapes

### 4.1 Court terme (avant fin janvier)
1. **Olivier — certificat HTTPS** : confirmer comment le certificat du site se renouvelle (enregistrements `_acme-challenge`) avant de changer les serveurs de noms. Brouillon prêt, à relire avec JF.
2. **Bascule DNS** chez GoDaddy vers le compte Cloudflare de JF (`peyton` / `wally`), une fois la réponse d'Olivier reçue. Ajouter Olivier comme administrateur de la zone.
3. **`reserver.lesoiseaux.ca`** : Worker Cloudflare devant Cloud Run, puis changer la cible des redirections `/groupes` et `/en/groupes`.
4. **Agenda et dossier automatiques** (Drive partagé fait) : dans Cloud Shell, `gcloud services enable drive.googleapis.com`, puis `GROUP_JOBS=registre+email_notify+drive_folder` ; JF ajoute `calendar.events` à la délégation Workspace, puis on ajoute `calendar_event`. Planificateur toutes les 10 minutes vers `/api/jobs/run` (voir `02-deployment.md`, Step 11).
7. **Dossier « Samedis Manouche »** : encore dans le Drive personnel de JF ; à glisser dans « Groupes 552 » pour que l'outil puisse y déposer des pièces.
8. **Concerts 2027 de Marc** : formule, estimé et termes à définir, puis modèles dans le Groupe générique.
9. **Menu 3 services groupes** (Guillaume) : promis aux organisateurs dans les offres de janvier.
5. **Courriel** : clé DKIM Google Workspace et adresse DMARC réelle (aujourd'hui `dmarc@yourdomain.com`).
6. **Julian** dans les destinataires du courriel de groupes, quand JF valide.

### 4.2 Formulaire dans toutes les langues (souhait de JF, 23 déc.)
But : un client peut remplir le formulaire de groupes dans sa langue ; l'équipe garde tout en français.
- **Déjà prêt** : la langue est enregistrée avec chaque demande (texte libre en base), affichée au Registre (« Langue ») et dans le courriel.
- **À faire** :
  1. sortir les textes du formulaire et des messages du serveur dans un fichier par langue (`fr`, `en`, puis `es`, `pt`, `it`, `de`, `zh`, `ar`…) ;
  2. une seule route `/{langue}/groupes`, avec choix de langue en haut de page et détection de la langue du navigateur ;
  3. traductions préparées par IA puis relues par une personne qui parle la langue (les consentements ont une portée légale) ;
  4. langues de droite à gauche (arabe, hébreu) : mise en page miroir ;
  5. redirection WordPress générique ou une par langue du site.
- Coût : environ une journée pour la structure, puis 1 à 2 heures par langue ajoutée (traduction et relecture).
- Lien avec le produit : la traduction dans toutes les langues fait partie des besoins de base de l'outil (v0.2).

### 4.3 Canaux, IA et sécurité (souhait de JF, 23 déc. 2026)
À concevoir avec nos agents (Edgar et l'équipe), pour un restaurant générique : l'outil tiers de réservation des
Oiseaux (Spectra) peut changer en 2027 ; d'ici là, les routines demandent l'accès à l'outil tiers quand il le faut,
pour produire les rapports les plus complets possible, avant de décider de l'abandonner.

| Volet | But | Premières pistes (à valider) |
|---|---|---|
| Texto / SMS | Recevoir et suivre les demandes de table et de groupe par texto | Numéro du restaurant relié à un service SMS (ex. Twilio), conversation reprise dans la fiche du client et le Registre |
| Messenger, Instagram | Même chose pour les messages de la page Facebook et d'Instagram | API Meta (Messenger Platform, Instagram Messaging) ; réponses préparées, validées par une personne au début |
| WhatsApp | Clientèle internationale et groupes | WhatsApp Business Platform (API Meta) ; mêmes règles que le texto |
| Téléphone (voix) | Répondre et prendre une réservation par la voix, en français, en anglais et dans d'autres langues | Agent vocal relié au même moteur de disponibilités ; transfert à une personne en tout temps ; enregistrement seulement avec consentement |
| Référencement par les IA | Que les assistants (ChatGPT, Claude, Gemini, Perplexity, Copilot…) trouvent et recommandent le restaurant avec des informations justes | Données structurées schema.org (Restaurant, Menu, Reservation), fichier llms.txt, fiches à jour (Google, OpenAI Business Hub déjà amorcé), menu en texte et pas seulement en PDF |
| Interaction avec les IA | Qu'un assistant puisse vérifier une disponibilité et réserver pour un client | API publique documentée et serveur MCP (lecture des disponibilités, demande de réservation, demande de groupe), avec confirmation par le client et limites anti-abus |
| Sécurité des données (« AI conscious ») | Protéger les clients quand des IA lisent et écrivent | Loi 25 (consentement, finalité, conservation) ; données minimales envoyées aux modèles ; aucune donnée de paiement ; défense contre les injections de consignes dans les messages entrants ; journal de chaque action d'agent ; une personne valide tout envoi ou changement important |

Principe commun : une seule boîte de réception pour tous les canaux, rattachée à la fiche du client et, pour les
groupes, au Registre ; les agents préparent, une personne valide.

**Deux phases (JF, 23 déc. 2026)** : (1) optimiser l'écrit (chat : texto, Messenger, WhatsApp, courriel, formulaire,
assistants IA) ; (2) ajouter la voix (FR, EN et autres langues) sur le même moteur. Le référencement IA avance en
parallèle : il coûte peu.

**Crédibilité** : le module des groupes vise plus de 90 % des demandes traitées automatiquement (brouillon, dossier,
pièces, agenda), en s'appuyant sur les groupes de 2026 et des six dernières années. À mesurer avant de l'annoncer :
part des demandes dont le brouillon est envoyé sans retouche de fond, délai de première réponse, demandes omises.

#### Programmes des IA pour les petits commerces (à vérifier un par un, ils changent vite)
| IA | Ce qui existe (déc. 2026) | Pour Les Oiseaux |
|---|---|---|
| ChatGPT (OpenAI) | « Businesses in ChatGPT » / Business Hub (fiche, statistiques, agents ; bêta) et programme ChatGPT pour petites entreprises | Revendication déjà amorcée ; en déc. 2026, les restaurants ne peuvent réclamer qu'une fiche existante aux États-Unis : surveiller l'ouverture au Canada |
| Claude (Anthropic) | Claude for Small Business (connecteurs QuickBooks, Google Workspace, Canva, etc., dans Cowork) | Outil de travail interne (déjà en usage) plutôt que référencement |
| Gemini (Google) | Fiche d'établissement Google (Business Profile), reprise par la recherche, Maps et les fonctions IA de Google | Priorité : fiche Google complète et à jour |
| Apple (Siri, Apple Intelligence, Plans) | Apple Business Connect (fiche Plans, Siri, Messages, Wallet) | À réclamer ou vérifier |
| Grok (xAI), Mistral (Le Chat), Copilot, Perplexity | Pas de programme de fiche connu à ce jour ; ils lisent le Web | Site clair, données structurées, llms.txt, menus en texte |
| Ollama, Qwen | Modèles et outils à faire tourner soi-même, pas des programmes de référencement | Pertinents pour le serveur IA local avec Mikael (ci-dessous) |

#### Références d'emplacement (cohérentes partout)
Les Oiseaux de Passage · 554–552, avenue Duluth Est · Le Plateau-Mont-Royal · Montréal (Québec) · Canada. Mêmes nom,
adresse, téléphone et heures dans le site (schema.org Restaurant avec adresse, géolocalisation et quartier), Google,
Apple, ChatGPT, Tripadvisor et les réseaux sociaux ; mots clés de quartier : Plateau, avenue Duluth, terrasse, apportez
votre vin, salle privée.

#### Cadence des mises à jour
- **Annuelles** (janvier, ou au changement) : description, catégories, heures de base, prix de l'année (groupes,
  table d'hôte), photos de fond, fiches des plateformes IA, données structurées du site.
- **Périodiques** (à chaque changement ou selon le calendrier de Magali) : menu du moment, carte des boissons, heures
  des Fêtes et fermetures, concerts et événements, offres de saison (janvier-février), publications sur les réseaux
  sociaux (Camille). Chaque mise à jour périodique part du calendrier commun et s'enchaîne : site → fiches Google,
  Apple et ChatGPT → réseaux sociaux.

#### Serveur IA local (Mixed-Methods, avec Mikael)
Projet toujours actif ; mise en service prévue début janvier, février au plus tard. Usages visés : tâches sur des
données sensibles sans les envoyer à un service externe (modèles ouverts, ex. avec Ollama ou Qwen), traitement en
lot des historiques de groupes. Agent distinct pour ce chantier.

### 4.4 Avant d'ouvrir l'outil à d'autres restaurants
Inchangé depuis la v0.2 : confirmations et rappels (texto ou courriel), avis Google après la visite, CRM avec
consentement, robustesse (plans B et C, alerte de disponibilité), revue juridique (MEV, transparence des IA).

## 5. Risques à surveiller
- **Bascule DNS** : une erreur coupe le site ou les courriels. On ne bascule qu'avec la zone vérifiée ligne par ligne et la confirmation d'Olivier.
- **Canaux ouverts aux IA** : chaque nouveau canal (texto, messageries, voix, accès par d'autres IA) est une porte d'entrée pour des messages malveillants ; rien n'est envoyé ni modifié sans validation tant que les garde-fous ne sont pas éprouvés.
- **Comptes et accès** : la validation en deux étapes est maintenant obligatoire pour Google Cloud ; garder un second administrateur pour ne jamais être bloqué.
- **Le module groupes peut avaler le projet** : il est riche et propre aux Oiseaux. Toute nouveauté qui ne règle pas un problème vu aux Oiseaux va sur la liste d'après-pilote.
- **Une seule personne qui sait tout** : code, décisions et procédures restent dans ce dépôt (ce plan, `02-deployment.md`).
