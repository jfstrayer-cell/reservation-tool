# 02 — Putting the pilot online (Google Cloud, Montréal)

Project: `fifth-handbook-515310-b7` · Region: `northamerica-northeast1` (Montréal)

Everything below is typed in **Cloud Shell**, the terminal built into the Google Cloud console
(icon `>_` at the top right of console.cloud.google.com). Nothing to install on your computer.
Run the steps in order; each one says what you should see.

| Piece | Service | Approx. cost |
|---|---|---|
| The app | Cloud Run (`reservation`) | Within the free tier at pilot volume |
| The database | Cloud SQL PostgreSQL 16, smallest shared machine, daily backups | Roughly $10–15 / month |
| Passwords and keys | Secret Manager | A few cents |

## Step 1 — Settings for this session

```bash
gcloud config set project fifth-handbook-515310-b7
export PROJECT=fifth-handbook-515310-b7 REGION=northamerica-northeast1
gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com
```
Expect: `Operation ... finished successfully` (can take a minute).

## Step 2 — The database (about 10 minutes, mostly waiting)

```bash
gcloud sql instances create reservation-db --database-version=POSTGRES_16 --region=$REGION \
  --edition=ENTERPRISE --tier=db-f1-micro --storage-size=10 --availability-type=zonal \
  --backup-start-time=08:00 --enable-point-in-time-recovery
gcloud sql databases create reservation --instance=reservation-db
export DB_PASS=$(openssl rand -base64 24 | tr -d '/+=')
gcloud sql users create app --instance=reservation-db --password="$DB_PASS"
```
Expect: the instance shows `RUNNABLE`, then `Created database` and `Created user`.
Backups run daily at 03:00 Montréal time (08:00 UTC).

## Step 3 — Secrets (never typed into chat or code)

```bash
printf "postgres://app:${DB_PASS}@/reservation?host=/cloudsql/${PROJECT}:${REGION}:reservation-db" \
  | gcloud secrets create DATABASE_URL --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create SESSION_SECRET --data-file=-
read -s -p "Code de l'équipe (au moins 6 chiffres) : " PIN; echo
printf "%s" "$PIN" | gcloud secrets create STAFF_PIN --data-file=-
```
Expect: three `Created version [1]` lines. The team code is the one Julian's team will type on the tablet.

## Step 4 — An identity for the app, with only the rights it needs

```bash
gcloud iam service-accounts create reservation-run --display-name="Reservation app"
export SA=reservation-run@${PROJECT}.iam.gserviceaccount.com
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/cloudsql.client
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
```

## Step 5 — Get the code into Cloud Shell

```bash
gh auth login        # choose GitHub.com, HTTPS, "Login with a web browser", enter the code shown
gh repo clone jfstrayer-cell/reservation-tool && cd reservation-tool
```

## Step 6 — Build and deploy (about 5 minutes)

```bash
gcloud run deploy reservation --source . --region=$REGION \
  --service-account=$SA \
  --add-cloudsql-instances=${PROJECT}:${REGION}:reservation-db \
  --set-secrets=DATABASE_URL=DATABASE_URL:latest,STAFF_PIN=STAFF_PIN:latest,SESSION_SECRET=SESSION_SECRET:latest \
  --allow-unauthenticated --min-instances=0 --max-instances=2 --memory=512Mi
```
If asked to create an Artifact Registry repository, answer `Y`.
Expect at the end: `Service URL: https://reservation-….run.app`.

On start, the app creates its tables and loads Les Oiseaux's configuration (tables A1–A12, hours) if they aren't there yet.

## Step 7 — Check

- Open `https://reservation-….run.app/api/health` → `{"ok":true}`.
- Open `https://reservation-….run.app/staff` → login page; enter the team code → empty day for Les Oiseaux.

## Step 8 — Email to the team for each group request (pilot: JF only)

What it does: each group request is saved first; then an email with the one-page PDF sheet goes to the
addresses in `GROUP_NOTIFY_TO`. Nothing is ever sent to the guest. If Gmail fails, the app retries
(after 1 min, then 5 min); after 3 failures it sends one alert to `ALERT_TO`. The request is never lost.

### Rights given to the app (minimum needed)

| Right | Where | Why |
|---|---|---|
| `roles/iam.serviceAccountTokenCreator` **on itself only** | IAM, on `reservation-run@…` | Lets the app sign its own short-lived Workspace tokens. No key file exists anywhere. |
| Domain-wide delegation, scope `https://www.googleapis.com/auth/gmail.send` only | Google Workspace admin console | Lets the app **send** (not read) email as the `MAIL_FROM` address. |

⚠️ Domain-wide delegation lets the app send as any `@lesoiseaux.ca` address, not only JF's. The code only
ever uses `MAIL_FROM`, and only the app's own identity can sign for it, but keep this scope list as short as
possible. Later steps (Drive, Calendar) will add `drive.file` and `calendar.events`, documented here when added.

### Commands (Cloud Shell)

```bash
export PROJECT=fifth-handbook-515310-b7 REGION=northamerica-northeast1
export SA=reservation-run@${PROJECT}.iam.gserviceaccount.com
gcloud services enable iamcredentials.googleapis.com gmail.googleapis.com
gcloud iam service-accounts add-iam-policy-binding $SA --member=serviceAccount:$SA --role=roles/iam.serviceAccountTokenCreator
gcloud iam service-accounts describe $SA --format='value(oauth2ClientId)'   # note this number: the "client ID"
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create JOBS_TOKEN --data-file=-
```

### In the Google Workspace admin console (super administrator, once)

1. admin.google.com → **Sécurité** → **Accès et contrôle des données** → **Commandes des API**.
2. **Gérer la délégation au niveau du domaine** → **Ajouter**.
3. ID client : the number printed above. Champs d'application OAuth : `https://www.googleapis.com/auth/gmail.send`
4. **Autoriser**. It can take a few minutes to apply.

### Switch it on (deploy with the settings)

```bash
cd ~/reservation-tool && git pull && gcloud run deploy reservation --source . --region=$REGION \
  --update-env-vars=GROUP_JOBS=email_notify,GROUP_NOTIFY_TO=jfstrayer@lesoiseaux.ca,MAIL_FROM=jfstrayer@lesoiseaux.ca,ALERT_TO=jfstrayer@lesoiseaux.ca,APP_BASE_URL=https://reservation-291649968689.northamerica-northeast1.run.app \
  --update-secrets=JOBS_TOKEN=JOBS_TOKEN:latest
```
Current setting (22 Dec. 2026): `GROUP_JOBS=registre+email_notify`, `GROUP_NOTIFY_TO=info@lesoiseaux.ca` (lands in JF's Gmail);
`GROUP_NOTIFY_CC=jfstrayer@lesoiseaux.ca` (23 Dec.): without it Gmail files the message under Sent only, because info@ lands in
the same mailbox as the sender; with the copy it reaches the Inbox, unread. `MAIL_FROM` stays `jfstrayer@lesoiseaux.ca`
(delegation can only send as a real user, not an alias such as info@). Domain-wide delegation for `gmail.send` was added on 23 Dec. 2026
(client ID 113346679081292068171).

To add Julian later, change only the setting (no new code):
`gcloud run services update reservation --region=$REGION --update-env-vars=GROUP_NOTIFY_TO=julian@lesoiseaux.ca,GROUP_NOTIFY_CC=jfstrayer@lesoiseaux.ca`

To switch emails off at once: `--update-env-vars=GROUP_JOBS=` (requests keep being saved and shown in /staff/groupes).

### Automatic retries every 10 minutes (Cloud Scheduler, optional but recommended)

Without it, a failed email is retried the next time someone opens /staff/groupes.
```bash
gcloud services enable cloudscheduler.googleapis.com
gcloud scheduler jobs create http reservation-group-jobs --location=$REGION --schedule="*/10 * * * *" \
  --uri=https://reservation-291649968689.northamerica-northeast1.run.app/api/jobs/run --http-method=POST \
  --headers=X-Jobs-Token=$(gcloud secrets versions access latest --secret=JOBS_TOKEN)
```

## Step 9 — Line in the Registre des groupes (Google Sheets) and entry in the Journal

What it does: for each group request, one line in the **Registre** tab (status « Demande », J-15 and J-7
computed, 48-hour reply deadline in « Prochaine action »), one line in **Échanges**, and a short entry at
the end of the **Journal des changements**. Each step checks first, so a retry never creates a duplicate.
If the request's ID (AAAA-MM-JJ-XXX) is already in the Registre for another group, no line is added and the
Journal says so.

Rule for the team and the routines: **new requests from the form are added by the tool only**; the Tuesday
routine and JF update statuses and notes, they do not add these lines.

### Rights (minimum needed)

| Right | Where | Why |
|---|---|---|
| **Editor on the Registre and on the Journal only** | Drive → Partager, with `reservation-run@fifth-handbook-515310-b7.iam.gserviceaccount.com` (no notification) | The app sees only these two files, nothing else in anyone's Drive. No Workspace delegation. |
| Sheets API and Docs API enabled | Google Cloud project | To write the line and the entry. |

### Commands (Cloud Shell)

```bash
gcloud services enable sheets.googleapis.com docs.googleapis.com
gcloud run services update reservation --region=northamerica-northeast1 \
  --update-env-vars=GROUP_JOBS=email_notify+registre,REGISTRE_SHEET_ID=1QP-9PDiP4Jb3GOlnpyfbTupOzqMSTR5oPoDai1-5FxQ,JOURNAL_DOC_ID=18El66P465zUcMbPpc3ZbdDUGfHuYKkr28rtvFPONQOo
```
`GROUP_JOBS` lists the actions switched on. In `gcloud`, separate them with `+` as above, or use
`--env-vars-file` (a comma inside one variable would be read as a new variable). To switch on the Registre
only (before the email rights are ready): `GROUP_JOBS=registre`.

## Step 10 — Event in the 552 Google calendar, following the request's status

What it does: for each group request, an event in the 552 calendar at the requested date and time (18 h if
none was given), lasting 4 h: « [DEMANDE] Groupe de [nb] — [occasion] — [nom] », tentative, orange, with all
the sheet's details and the link to /staff/groupes. When staff mark the request in /staff/groupes:
**Confirmée** → « [CONFIRMÉ] », green; **Annulée** → « [ANNULÉ] », grey, shown as free. The event id comes from
the request, so a retry never creates a second event.

Statuses in /staff/groupes now follow the Registre: Demande → Offre envoyée → Confirmée, and Annulée.

### Rights (minimum needed)

The domain's sharing policy does not allow giving edit rights on a calendar to an address outside
lesoiseaux.ca, and the app's own identity is outside (checked on 17 Dec. 2026: the edit options are greyed out).
So the app writes in the 552 calendar **as JF**, through the same domain-wide delegation as Step 8:

| Right | Where | Why |
|---|---|---|
| Domain-wide delegation, scope `https://www.googleapis.com/auth/calendar.events` (added to the same entry as `gmail.send`) | Google Workspace admin console, same entry as Step 8: `https://www.googleapis.com/auth/gmail.send,https://www.googleapis.com/auth/calendar.events` | Lets the app create and update events (not read other data) in the calendars JF can edit. The code only uses `CALENDAR_ID`. |
| Calendar API enabled | Google Cloud project | To create and update events. |

Not recommended: opening the domain's external sharing to "can edit" so the calendar could be shared with the
app directly; that would loosen the rule for every calendar of the organisation.

### Commands (Cloud Shell)

```bash
gcloud services enable calendar-json.googleapis.com
gcloud run services update reservation --region=northamerica-northeast1 \
  --update-env-vars=GROUP_JOBS=registre+calendar_event,CALENDAR_AS_USER=jfstrayer@lesoiseaux.ca,CALENDAR_ID=c_e9a3bf10b4cc3ab6e96b487cdcf6f70b97f68c6cf8c14db339430b7e255bc9eb@group.calendar.google.com
```
(keep `email_notify` in `GROUP_JOBS` once Step 8 is done: `email_notify+registre+calendar_event`)

## Later (not needed for the first test)

- `reserver.lesoiseaux.ca` pointing to the app (DNS record at your domain provider).
- `--min-instances=1` before the switch from Spectra, so the first request of the evening never waits for a cold start (adds a few dollars a month).
- Uptime alert to JF's phone using `/api/health`.

## Step 10 — Automatic deploy after each merge

What it does: when a pull request is merged into `main` and the tests (CI) pass, GitHub deploys the new
version to Cloud Run and checks `/api/health`. The service's settings (secrets, variables, database) are kept.
No key file: GitHub proves its identity to Google (Workload Identity Federation), and only this repository's
`main` branch is accepted. The deploying identity (`github-deploy@…`) can deploy the app but cannot read secrets.

Once, in Cloud Shell:
```bash
cd ~/reservation-tool && git pull && bash scripts/setup-auto-deploy.sh
```
Expect at the end: `OK : déploiement automatique activé`, and a first deploy running in GitHub → Actions.

To pause automatic deploys: `gh variable set AUTO_DEPLOY --body false --repo jfstrayer-cell/reservation-tool`.
To redeploy by hand: GitHub → Actions → Deploy → Run workflow, or the command below.

## Updating the app by hand (if automatic deploys are paused)

```bash
cd ~/reservation-tool && git pull && gcloud run deploy reservation --source . --region=northamerica-northeast1
```

## Step 11 — Group folder in Drive, confirmation levels, calendar clean-up (23 Dec. 2026)

What it does, for each new group request (job `drive_folder`): in « Les Oiseaux — Groupes (552) », a folder
« AAMMJJ - Prénom Nom (organisme) » with its « old » subfolder and drafts to review before sending: the group sheet (PDF),
the record of exchanges (Word), the T&C and the estimate filled from the Office templates of « Groupe générique / Modèles
Office » (most likely formula: « apportez votre vin », or « salle seule » when the client brings a caterer; prices of the
event's year), and the latest final menu of « Menus / 3 services » (none if the event is more than 3 months away). Links are
written in the Registre (« Dossier du groupe », « Fiche »). A retry never duplicates a file, and never overwrites one.

Statuses: demandé → réservé (date held, offer approved) → confirmé (room fees paid) → annulé. The calendar entry follows:
« [EN ATTENTE] » yellow (temporary: to confirm or delete), « [RÉSERVÉ] » orange, « [CONFIRMÉ] » green, « [ANNULÉ] » grey,
deleted 7 days after the cancellation (job `calendar_cleanup`; needs the job runner every 10 minutes, Step 8 scheduler).

### Access (no delegation on JF's Drive)
1. Shared drive « Groupes 552 »: JF manager; the app's service account
   `reservation-run@fifth-handbook-515310-b7.iam.gserviceaccount.com` as **Gestionnaire de contenu**.
2. The folder « Les Oiseaux — Groupes (552) » is moved into it (ids and links do not change).
3. Calendar: add `https://www.googleapis.com/auth/calendar.events` to the same domain-wide delegation entry as `gmail.send`.

### Switch it on
```bash
gcloud services enable drive.googleapis.com
gcloud run services update reservation --region=northamerica-northeast1 \
  --update-env-vars=GROUP_JOBS=registre+email_notify+drive_folder+calendar_event
```
Optional overrides: `DRIVE_GROUPS_FOLDER_ID`, `DRIVE_MENU_FOLDER_ID`, `TPL_TC_BYOB`, `TPL_TC_SALLE`, `TPL_ESTIME`, `TPL_ESTIME_SALLE`.
