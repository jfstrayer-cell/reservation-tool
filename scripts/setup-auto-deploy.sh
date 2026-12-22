#!/usr/bin/env bash
# À lancer une seule fois dans Cloud Shell : bash scripts/setup-auto-deploy.sh
# Donne à GitHub (ce dépôt seulement) le droit de déployer le service Cloud Run « reservation ». Aucune clé n'est créée.
set -euo pipefail
PROJECT=fifth-handbook-515310-b7
REPO=jfstrayer-cell/reservation-tool
SA=github-deploy@${PROJECT}.iam.gserviceaccount.com
RUN_SA=reservation-run@${PROJECT}.iam.gserviceaccount.com
gcloud config set project $PROJECT
NUM=$(gcloud projects describe $PROJECT --format='value(projectNumber)')

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com

gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe reservation-tool --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc reservation-tool --location=global --workload-identity-pool=github \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref \
    --attribute-condition="assertion.repository=='${REPO}' && assertion.ref=='refs/heads/main'"

gcloud iam service-accounts describe $SA >/dev/null 2>&1 || \
  gcloud iam service-accounts create github-deploy --display-name="Déploiement depuis GitHub"
for ROLE in roles/run.developer roles/cloudbuild.builds.editor roles/artifactregistry.writer roles/storage.admin roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=$ROLE --condition=None >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding $RUN_SA --member=serviceAccount:$SA --role=roles/iam.serviceAccountUser >/dev/null
# Le build (--source) roule sous le compte de build par défaut du projet : il lui faut le rôle Cloud Run Builder,
# et github-deploy doit pouvoir l'utiliser (ajouté le 22 déc. 2026 après un premier échec « default service account is missing required IAM permissions »).
BUILD_SA=$(gcloud builds get-default-service-account --format='value(serviceAccountEmail)' 2>/dev/null | sed 's#.*/##')
BUILD_SA=${BUILD_SA:-${NUM}-compute@developer.gserviceaccount.com}
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$BUILD_SA --role=roles/run.builder --condition=None >/dev/null
gcloud iam service-accounts add-iam-policy-binding $BUILD_SA --member=serviceAccount:$SA --role=roles/iam.serviceAccountUser >/dev/null
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${NUM}/locations/global/workloadIdentityPools/github/attribute.repository/${REPO}" >/dev/null

gh variable set AUTO_DEPLOY --body true --repo $REPO
gh workflow run Deploy --repo $REPO
echo "OK : déploiement automatique activé. Premier déploiement lancé : https://github.com/${REPO}/actions"
