import { getRestaurant, todayIn } from "../../src/server/context";
import GroupForm, { type Lang } from "./GroupForm";

// Public group request page, in French (/groupes) or English (/groups).
// "No payment" is mentioned once, here in the intro (JF, 17 Dec. 2026).
const PAGE = {
  fr: {
    title: "Groupes et salle privée",
    intro: "Notre salle privée du 552, avenue Duluth Est, reçoit les groupes de 8 à 35 convives : soupers, cocktails dînatoires, réceptions avec votre traiteur, concerts. Parlez-nous de votre événement : notre équipe vous contacte pour en discuter et confirmer votre réservation. Aucun paiement n’est demandé pour envoyer une demande.",
    switchLabel: "English", switchHref: "/groups",
  },
  en: {
    title: "Groups and private room",
    intro: "Our private room at 552 Duluth Avenue East welcomes groups of 8 to 35 guests: dinners, cocktail receptions, events with your own caterer, concerts. Tell us about your event: our team will contact you to discuss it and confirm your booking. No payment is required to send a request.",
    switchLabel: "Français", switchHref: "/groupes",
  },
};

export default async function GroupsPage({ lang }: { lang: Lang }) {
  const r = await getRestaurant();
  const t = PAGE[lang];
  return (
    <main className="wrap g-page" lang={lang}>
      <p className="g-lang"><a href={t.switchHref} hrefLang={lang === "fr" ? "en" : "fr"}>{t.switchLabel}</a></p>
      {r.config.brand?.logo && <img className="logo g-logo" src={r.config.brand.logo} alt={r.config.restaurant.name} />}
      <h1>{t.title}</h1>
      <p className="g-intro">{t.intro}</p>
      <GroupForm today={todayIn(r.config.restaurant.timeZone)} lang={lang} />
      <p className="g-foot muted">Les Oiseaux de Passage · 554–552, {lang === "fr" ? "avenue Duluth Est" : "Duluth Avenue East"}, Montréal · 514 849-8844</p>
    </main>
  );
}
