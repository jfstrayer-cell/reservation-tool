// Google Workspace access for the app, without any key file.
//
// On Cloud Run the app runs as the service account reservation-run@… . To act as a Workspace user
// (e.g. send from jfstrayer@lesoiseaux.ca), it signs a short-lived token request with the IAM
// Credentials API ("keyless domain-wide delegation"). Rights needed, documented in docs/02-deployment.md:
//   1. IAM: the service account has roles/iam.serviceAccountTokenCreator on itself.
//   2. Google Workspace admin: domain-wide delegation for the service account's client ID, limited to
//      the scopes below (gmail.send now; drive.file and calendar.events later).

const METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default";
export const SCOPES = {
  gmailSend: "https://www.googleapis.com/auth/gmail.send",
  sheets: "https://www.googleapis.com/auth/spreadsheets",
  docs: "https://www.googleapis.com/auth/documents",
  calendarEvents: "https://www.googleapis.com/auth/calendar.events",
  drive: "https://www.googleapis.com/auth/drive", // app identity only: reaches just the shared drive it is a member of
} as const;

const cache = new Map<string, { token: string; exp: number }>();

async function metadata(path: string): Promise<string> {
  const res = await fetch(`${METADATA}/${path}`, { headers: { "Metadata-Flavor": "Google" } });
  if (!res.ok) throw new Error(`Métadonnées Google indisponibles (${res.status}) : l'app ne tourne pas sur Google Cloud ?`);
  return res.text();
}

async function check(res: Response, what: string): Promise<any> {
  const text = await res.text();
  if (!res.ok) throw new Error(`${what} : HTTP ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

/**
 * Access token for the app's own identity (no Workspace user). It only reaches the files explicitly
 * shared with the service account (e.g. the Registre and the Journal), nothing else in anyone's Drive.
 */
export async function appToken(scopes: string[]): Promise<string> {
  const key = `app|${scopes.join(" ")}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const tok = JSON.parse(await metadata(`token?scopes=${encodeURIComponent(scopes.join(","))}`));
  cache.set(key, { token: tok.access_token, exp: Date.now() + (tok.expires_in ?? 3600) * 1000 });
  return tok.access_token;
}

/** Calls a Google REST API with a bearer token; throws a readable error on failure. */
export async function googleApi(token: string, url: string, init: { method?: string; body?: unknown } = {}, what = "Google"): Promise<any> {
  return check(
    await fetch(url, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    }),
    what,
  );
}

/** Access token acting as `user` (a Workspace address) for the given scopes. Cached until shortly before expiry. */
export async function workspaceToken(user: string, scopes: string[]): Promise<string> {
  const key = `${user}|${scopes.join(" ")}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;

  const sa = process.env.GOOGLE_SERVICE_ACCOUNT || (await metadata("email")).trim();
  const own = JSON.parse(await metadata("token")).access_token as string;
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: sa, sub: user, scope: scopes.join(" "), aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
  const signed = await check(
    await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(sa)}:signJwt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${own}`, "Content-Type": "application/json" },
      body: JSON.stringify({ payload: JSON.stringify(claims) }),
    }),
    "Signature du jeton (droit « Service Account Token Creator » manquant ?)",
  );
  const tok = await check(
    await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signed.signedJwt }),
    }),
    "Délégation Google Workspace (autorisation dans la console d'administration manquante ?)",
  );
  cache.set(key, { token: tok.access_token, exp: Date.now() + (tok.expires_in ?? 3600) * 1000 });
  return tok.access_token;
}

export interface MailAttachment { filename: string; contentType: string; content: Uint8Array }
export interface Mail {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  text: string;
  attachments?: MailAttachment[];
}

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString("base64");
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const lines76 = (s: string) => s.replace(/.{76}/g, "$&\r\n");

/** Builds a MIME message (UTF-8 text + attachments). Exported for tests. */
export function buildMime(m: Mail): string {
  const boundary = `oiseaux-${Math.random().toString(36).slice(2)}`;
  const head = [
    `From: ${m.from}`,
    `To: ${m.to.join(", ")}`,
    ...(m.cc?.length ? [`Cc: ${m.cc.join(", ")}`] : []),
    `Subject: ${encodeHeader(m.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  const parts = [
    [`--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", lines76(b64(m.text))].join("\r\n"),
    ...(m.attachments ?? []).map((a) =>
      [`--${boundary}`, `Content-Type: ${a.contentType}; name="${encodeHeader(a.filename)}"`, "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${encodeHeader(a.filename)}"`, "", lines76(b64(a.content))].join("\r\n"),
    ),
  ];
  return `${head.join("\r\n")}\r\n\r\n${parts.join("\r\n")}\r\n--${boundary}--\r\n`;
}

/** Sends through Gmail as m.from. Returns the Gmail message id. */
export async function sendGmail(m: Mail): Promise<string> {
  const token = await workspaceToken(m.from, [SCOPES.gmailSend]);
  const raw = Buffer.from(buildMime(m)).toString("base64url");
  const sent = await check(
    await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
    }),
    "Envoi Gmail",
  );
  return sent.id as string;
}
