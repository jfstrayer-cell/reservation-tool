import type { Metadata } from "next";
import { getRestaurant, todayIn } from "../../src/server/context";
import GroupForm from "../groupes/GroupForm";

// English version of the group request form (/groups). The French one is /groupes.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Groups and private room — Les Oiseaux de Passage",
  robots: { index: true },
  alternates: { languages: { "fr-CA": "/groupes", "en-CA": "/groups" } },
};

export default async function GroupsPageEn() {
  const r = await getRestaurant();
  return (
    <main className="wrap g-page" lang="en-CA">
      {r.config.brand?.logo && <img className="logo g-logo" src={r.config.brand.logo} alt={r.config.restaurant.name} />}
      <p className="g-foot muted"><a href="/groupes" hrefLang="fr-CA">Français</a></p>
      <h1>Groups and private room</h1>
      <p className="g-intro">
        Our private room at 552 Duluth Avenue East welcomes groups of 8 to 35 guests: dinners, cocktail receptions,
        events with your own caterer, concerts. Tell us about your event: our team will contact you to discuss it
        and confirm your booking. No payment is required to send a request.
      </p>
      <GroupForm today={todayIn(r.config.restaurant.timeZone)} lang="en" />
      <p className="g-foot muted">Les Oiseaux de Passage · 554–552 Duluth Avenue East, Montréal · 514 849-8844</p>
    </main>
  );
}
