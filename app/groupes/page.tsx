import type { Metadata } from "next";
import GroupsPage from "./GroupsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Groupes et salle privée — Les Oiseaux de Passage",
  robots: { index: true },
  alternates: { languages: { "fr-CA": "/groupes", "en-CA": "/groups" } },
};

// /groupes?lang=en also shows the English version (handy for a translated site button).
export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  return <GroupsPage lang={lang === "en" ? "en" : "fr"} />;
}
