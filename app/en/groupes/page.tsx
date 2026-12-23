import type { Metadata } from "next";
import { getRestaurant, todayIn } from "../../../src/server/context";
import GroupForm from "../../groupes/GroupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Groups and private room — Les Oiseaux de Passage",
  robots: { index: true },
  alternates: { languages: { "fr-CA": "/groupes", "en-CA": "/en/groupes" } },
};

export default async function GroupsPageEn() {
  const r = await getRestaurant();
  return (
    <main className="wrap g-page" lang="en-CA">
      <p className="g-lang"><a href="/groupes" lang="fr" hrefLang="fr">Français</a></p>
      {r.config.brand?.logo && <img className="logo g-logo" src={r.config.brand.logo} alt={r.config.restaurant.name} />}
      <h1>Groups and private room</h1>
      <p className="g-intro">
        Our private room at 552 Duluth Avenue East welcomes groups of 8 to 35 guests: dinners, receptions with
        your own caterer, with or without live musicians. Tell us about your event: our team will contact you to discuss it and confirm
        your booking. No payment is required to send a request.
      </p>
      <GroupForm today={todayIn(r.config.restaurant.timeZone)} lang="en" />
      <p className="g-foot muted">Les Oiseaux de Passage · 554–552 Duluth Avenue East, Montréal · 514 849-8844</p>
    </main>
  );
}
