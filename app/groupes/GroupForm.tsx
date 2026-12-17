"use client";

import { useState } from "react";

export type Lang = "fr" | "en";

// Keep in step with GROUP_LIMITS in src/groups.ts.
const MIN_GUESTS = 8;
const MAX_GUESTS = 35;

// All guest-facing text, in French and English. The staff screen is always in French.
// "No payment" is said once only, in the page intro (JF, 17 Dec. 2026).
const TEXT = {
  fr: {
    options: [["gateau", "Gâteau apporté"], ["musiciens", "Musique ou musiciens"], ["decoration", "Décoration par le groupe"], ["ecran", "Écran ou karaoké"], ["verres", "Verres de dégustation"], ["plan_de_table", "Plan de table particulier"]],
    prefs: [["courriel", "Courriel"], ["sms", "Texto (SMS)"], ["telephone", "Appel téléphonique"]],
    short: { courriel: "courriel", sms: "texto", telephone: "téléphone" } as Record<string, string>,
    or: "ou",
    callTimes: [["matin", "Matin"], ["midi", "Midi"], ["apres_midi", "Après-midi"], ["soir", "Soir"]],
    formats: [["souper", "Souper servi à table"], ["cocktail", "Cocktail dînatoire (bouchées)"], ["traiteur", "Avec votre traiteur"], ["concert", "Concert"], ["autre", "Autre"]],
    tooSmall: `La salle privée reçoit les groupes à partir de ${MIN_GUESTS} personnes. Pour un plus petit groupe, réservez une table directement en ligne.`,
    tooBig: `La salle privée accueille jusqu’à ${MAX_GUESTS} convives. Envoyez-nous tout de même votre demande, ou appelez-nous au 514 849-8844 : nous verrons les possibilités avec vous.`,
    sizeHelp: `Notre salle privée reçoit de ${MIN_GUESTS} à ${MAX_GUESTS} convives. Pour un groupe au restaurant, sans salle privée, vous pouvez aussi réserver une table directement en ligne.`,
    offline: "Connexion impossible. Réessayez dans un instant.",
    genericError: "Erreur. Écrivez-nous à info@lesoiseaux.ca.",
    thanks: "Merci, votre demande est bien reçue.",
    followUp: (by: string) => `Notre équipe vous contactera d’ici 48 heures${by ? ` par ${by}` : ""} pour faire le suivi et confirmer votre réservation.`,
    reference: "Référence",
    question: "Une question d’ici là ? 514 849-8844 · info@lesoiseaux.ca",
    event: "Votre événement",
    optional: "(facultatif)",
    date: "Date souhaitée",
    altDate: "Date de rechange",
    arrival: "Heure d’arrivée",
    occasion: "Occasion",
    occasionPh: "Anniversaire, souper d’équipe…",
    guests: "Nombre de convives",
    upTo: "Jusqu’à",
    ifUnsure: "(si incertain)",
    eg: "ex.",
    format: "Formule",
    needs: "Autres besoins",
    allergies: "Allergies ou restrictions connues",
    allergiesNote: "(facultatif, à confirmer au plus tard 7 jours avant)",
    message: "Message",
    contact: "Vos coordonnées",
    name: "Nom",
    organisation: "Organisme",
    email: "Courriel",
    phone: "Téléphone",
    howReach: "Comment préférez-vous qu’on vous joigne\u00a0?",
    oneOrMore: "(un ou plusieurs choix)",
    bestTime: "Meilleur moment pour vous appeler",
    website: "Site web",
    consent: "J’accepte que Les Oiseaux de Passage utilisent mes renseignements pour traiter ma demande et les conservent dans leur dossier client.",
    required: "(obligatoire)",
    promoEmail: "Je souhaite recevoir les courriels promotionnels des Oiseaux de Passage.",
    promoSms: "Je souhaite recevoir les textos (SMS) promotionnels des Oiseaux de Passage.",
    unsubscribe: "Vous pouvez vous désabonner en tout temps. Vos renseignements ne sont jamais vendus ni partagés.",
    fix: "Quelques champs sont à corriger.",
    sending: "Envoi…",
    send: "Envoyer ma demande",
    after: "Notre équipe vous contacte d’ici 48 heures pour faire le suivi et confirmer la réservation.",
  },
  en: {
    options: [["gateau", "Bringing a cake"], ["musiciens", "Music or musicians"], ["decoration", "Decorations by the group"], ["ecran", "Screen or karaoke"], ["verres", "Tasting glasses"], ["plan_de_table", "Special seating plan"]],
    prefs: [["courriel", "Email"], ["sms", "Text (SMS)"], ["telephone", "Phone call"]],
    short: { courriel: "email", sms: "text", telephone: "phone" } as Record<string, string>,
    or: "or",
    callTimes: [["matin", "Morning"], ["midi", "Noon"], ["apres_midi", "Afternoon"], ["soir", "Evening"]],
    formats: [["souper", "Seated dinner"], ["cocktail", "Cocktail reception (bites)"], ["traiteur", "With your caterer"], ["concert", "Concert"], ["autre", "Other"]],
    tooSmall: `The private room welcomes groups of ${MIN_GUESTS} or more. For a smaller party, book a table online.`,
    tooBig: `The private room seats up to ${MAX_GUESTS} guests. Send us your request anyway, or call us at 514 849-8844: we’ll look at the options with you.`,
    sizeHelp: `Our private room welcomes ${MIN_GUESTS} to ${MAX_GUESTS} guests. For a group in the main dining room, without the private room, you can also book a table online.`,
    offline: "Unable to connect. Please try again in a moment.",
    genericError: "Error. Please email info@lesoiseaux.ca.",
    thanks: "Thank you, we’ve received your request.",
    followUp: (by: string) => `Our team will contact you within 48 hours${by ? ` by ${by}` : ""} to follow up and confirm your booking.`,
    reference: "Reference",
    question: "Any questions in the meantime? 514 849-8844 · info@lesoiseaux.ca",
    event: "Your event",
    optional: "(optional)",
    date: "Preferred date",
    altDate: "Alternate date",
    arrival: "Arrival time",
    occasion: "Occasion",
    occasionPh: "Birthday, team dinner…",
    guests: "Number of guests",
    upTo: "Up to",
    ifUnsure: "(if unsure)",
    eg: "e.g.",
    format: "Format",
    needs: "Other needs",
    allergies: "Known allergies or dietary restrictions",
    allergiesNote: "(optional, to be confirmed no later than 7 days before)",
    message: "Message",
    contact: "Your contact information",
    name: "Name",
    organisation: "Organization",
    email: "Email",
    phone: "Phone",
    howReach: "How would you prefer we reach you?",
    oneOrMore: "(one or more)",
    bestTime: "Best time to call you",
    website: "Website",
    consent: "I agree that Les Oiseaux de Passage may use my information to process my request and keep it in their client file.",
    required: "(required)",
    promoEmail: "I would like to receive promotional emails from Les Oiseaux de Passage.",
    promoSms: "I would like to receive promotional texts (SMS) from Les Oiseaux de Passage.",
    unsubscribe: "You can unsubscribe at any time. Your information is never sold or shared.",
    fix: "A few fields need correcting.",
    sending: "Sending…",
    send: "Send my request",
    after: "Our team will contact you within 48 hours to follow up and confirm the booking.",
  },
};

export default function GroupForm({ today, mode = "guest", lang = "fr" }: { today: string; mode?: "guest" | "staff"; lang?: Lang }) {
  const staff = mode === "staff";
  const T = TEXT[staff ? "fr" : lang];
  const [f, setF] = useState({
    eventDate: "", alternateDate: "", arrivalTime: "18:30", guestsMin: "", guestsMax: "", occasion: "",
    eventFormat: "souper", dietaryNotes: "", message: "", contactName: "", organisation: "", email: "", phone: "", website: "", callTime: "",
  });
  const [prefs, setPrefs] = useState<string[]>(["courriel"]);
  const [promoEmail, setPromoEmail] = useState(false);
  const [promoSms, setPromoSms] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string; notices: string[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (k: string) => setOptions((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]));
  const togglePref = (k: string) => setPrefs((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const wantsCall = prefs.includes("telephone");
  const needsPhone = wantsCall || prefs.includes("sms") || promoSms;
  const top = Number(f.guestsMax || f.guestsMin);
  const sizeHint = !f.guestsMin ? null : top < MIN_GUESTS ? T.tooSmall : top > MAX_GUESTS ? T.tooBig : null;
  const reachBy = T.prefs.filter(([k]) => prefs.includes(k)).map(([k]) => T.short[k]).join(prefs.length > 2 ? ", " : ` ${T.or} `).replace(/, ([^,]*)$/, ` ${T.or} $1`);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    const res = await fetch(staff ? "/api/staff/groups" : "/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, guestsMin: Number(f.guestsMin), guestsMax: f.guestsMax ? Number(f.guestsMax) : undefined, options, consent,
        contactPrefs: prefs, callTime: wantsCall ? f.callTime : undefined, promoEmail, promoSms, language: staff ? undefined : lang }),
    }).catch(() => null);
    setBusy(false);
    if (!res) return setFailure(T.offline);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      setDone({ reference: data.reference ?? "", notices: data.notices ?? [] });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (data.errors) setErrors(data.errors);
    else setFailure(data.message ?? T.genericError);
  }

  if (done) {
    return (
      <section className="g-card g-done">
        <h2>{staff ? "Demande de groupe enregistrée." : T.thanks}</h2>
        <p>{staff ? "Elle apparaît dans les demandes de groupe. Vous pouvez dire au client que l’équipe le contactera d’ici 48 heures pour faire le suivi." : T.followUp(reachBy)}</p>
        {done.notices.map((n) => <p key={n} className="g-notice">{n}</p>)}
        {done.reference && <p className="muted">{T.reference} : {done.reference}</p>}
        {staff ? <p><a href="/staff/groupes">Voir les demandes de groupe</a> · <a href="/staff">Retour aux réservations</a></p> : <p className="muted">{T.question}</p>}
      </section>
    );
  }

  const err = (k: string) => errors[k] && <span className="g-error">{errors[k]}</span>;
  const opt = <small>{T.optional}</small>;

  return (
    <form className="g-card" onSubmit={submit} noValidate lang={staff ? "fr" : lang}>
      <fieldset>
        <legend>{T.event}</legend>
        <div className="g-row">
          <label>{T.date}<input type="date" min={today} value={f.eventDate} onChange={set("eventDate")} required />{err("eventDate")}</label>
          <label><span>{T.altDate} {opt}</span><input type="date" min={today} value={f.alternateDate} onChange={set("alternateDate")} />{err("alternateDate")}</label>
        </div>
        <div className="g-row">
          <label>{T.arrival}<input type="time" min="17:00" max="22:00" step={900} value={f.arrivalTime} onChange={set("arrivalTime")} />{err("arrivalTime")}</label>
          <label><span>{T.occasion} {opt}</span><input placeholder={T.occasionPh} value={f.occasion} onChange={set("occasion")} /></label>
        </div>
        <div className="g-row">
          <label>{T.guests}<input type="number" inputMode="numeric" min={1} max={200} placeholder={`${T.eg} 20`} value={f.guestsMin} onChange={set("guestsMin")} required />{err("guestsMin")}</label>
          <label><span>{T.upTo} <small>{T.ifUnsure}</small></span><input type="number" inputMode="numeric" min={1} max={200} placeholder={`${T.eg} 25`} value={f.guestsMax} onChange={set("guestsMax")} />{err("guestsMax")}</label>
        </div>
        {sizeHint ? <p className="g-notice" role="status">{sizeHint}</p> : <p className="g-help">{T.sizeHelp}</p>}
      </fieldset>

      <fieldset>
        <legend>{T.format}</legend>
        <div className="g-choices">
          {T.formats.map(([v, l]) => (
            <label key={v} className={f.eventFormat === v ? "g-choice on" : "g-choice"}><input type="radio" name="format" checked={f.eventFormat === v} onChange={() => setF({ ...f, eventFormat: v })} />{l}</label>
          ))}
        </div>
        {err("eventFormat")}
        <p className="g-q">{T.needs} {opt}</p>
        <div className="g-checks">
          {T.options.map(([k, l]) => (
            <label key={k} className="g-check"><input type="checkbox" checked={options.includes(k)} onChange={() => toggle(k)} />{l}</label>
          ))}
        </div>
        <label><span>{T.allergies} <small>{T.allergiesNote}</small></span>
          <textarea rows={2} value={f.dietaryNotes} onChange={set("dietaryNotes")} />
        </label>
        <label><span>{T.message} {opt}</span><textarea rows={3} value={f.message} onChange={set("message")} /></label>
      </fieldset>

      <fieldset>
        <legend>{staff ? "Coordonnées du client" : T.contact}</legend>
        <div className="g-row">
          <label>{T.name}<input autoComplete="name" value={f.contactName} onChange={set("contactName")} required />{err("contactName")}</label>
          <label><span>{T.organisation} {opt}</span><input autoComplete="organization" value={f.organisation} onChange={set("organisation")} /></label>
        </div>
        <div className="g-row">
          <label><span>{T.email} {staff && <small>(ou téléphone)</small>}</span><input type="email" autoComplete="email" value={f.email} onChange={set("email")} required />{err("email")}</label>
          <label><span>{T.phone} <small>{staff ? "(ou courriel)" : needsPhone ? "" : T.optional}</small></span><input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} />{err("phone")}</label>
        </div>
        <p className="g-q">{staff ? "Le client préfère être joint par" : T.howReach} <small>{T.oneOrMore}</small></p>
        <div className="g-choices">
          {T.prefs.map(([k, l]) => (
            <label key={k} className={prefs.includes(k) ? "g-choice on" : "g-choice"}><input type="checkbox" checked={prefs.includes(k)} onChange={() => togglePref(k)} />{l}</label>
          ))}
        </div>
        {err("contactPrefs")}
        {wantsCall && (
          <>
            <p className="g-q">{staff ? "Meilleur moment pour l’appeler" : T.bestTime}</p>
            <div className="g-choices">
              {T.callTimes.map(([k, l]) => (
                <label key={k} className={f.callTime === k ? "g-choice on" : "g-choice"}><input type="radio" name="callTime" checked={f.callTime === k} onChange={() => setF({ ...f, callTime: k })} />{l}</label>
              ))}
            </div>
            {err("callTime")}
          </>
        )}
        <input className="g-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={set("website")} placeholder={T.website} />
        <label className="g-check g-consent">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>{staff ? "Le client accepte que ses renseignements servent à traiter sa demande et soient conservés dans notre dossier client." : T.consent} <small>{T.required}</small></span>
        </label>
        {err("consent")}
        <label className="g-check">
          <input type="checkbox" checked={promoEmail} onChange={(e) => setPromoEmail(e.target.checked)} />
          <span>{staff ? "Le client veut recevoir nos courriels promotionnels." : T.promoEmail} {opt}</span>
        </label>
        <label className="g-check">
          <input type="checkbox" checked={promoSms} onChange={(e) => setPromoSms(e.target.checked)} />
          <span>{staff ? "Le client veut recevoir nos textos promotionnels." : T.promoSms} {opt}</span>
        </label>
        {!staff && <p className="g-help">{T.unsubscribe}</p>}
      </fieldset>

      {failure && <div className="error" role="alert">{failure}</div>}
      {Object.keys(errors).length > 0 && <div className="error" role="alert">{T.fix}</div>}
      <button className="primary g-submit" disabled={busy}>{busy ? T.sending : staff ? "Enregistrer la demande" : T.send}</button>
      {!staff && <p className="g-help center">{T.after}</p>}
    </form>
  );
}
