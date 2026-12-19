import type { Metadata } from "next";
import { getRestaurant, todayIn } from "../../src/server/context";
import { redirect } from "next/navigation";
import GroupForm from "./GroupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Groupes et salle privée — Les Oiseaux de Passage", robots: { index: true } };

export default async function GroupsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // /groupes?lang=en (or ?lang=en-CA) goes to the English form.
  const lang = (await searchParams).lang;
  if (typeof lang === "string" && lang.toLowerCase().startsWith("en")) redirect("/groups");
  const r = await getRestaurant();
  return (
    <main className="wrap g-page">
      {r.config.brand?.logo && <img className="logo g-logo" src={r.config.brand.logo} alt={r.config.restaurant.name} />}
      <p className="g-foot muted"><a href="/groups" hrefLang="en-CA">English</a></p>
      <h1>Groupes et salle privée</h1>
      <p className="g-intro">
        Notre salle privée du 552, avenue Duluth Est, reçoit les groupes de 8 à 35 convives : soupers, cocktails dînatoires,
        réceptions avec votre traiteur, concerts. Parlez-nous de votre événement : notre équipe vous contacte pour en discuter
        et confirmer votre réservation. Aucun paiement n’est demandé pour envoyer une demande.
      </p>
      <GroupForm today={todayIn(r.config.restaurant.timeZone)} />
      <p className="g-foot muted">Les Oiseaux de Passage · 554–552, avenue Duluth Est, Montréal · 514 849-8844</p>
    </main>
  );
}
