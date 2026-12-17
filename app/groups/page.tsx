import type { Metadata } from "next";
import GroupsPage from "../groupes/GroupsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Groups and private room — Les Oiseaux de Passage",
  robots: { index: true },
  alternates: { languages: { "fr-CA": "/groupes", "en-CA": "/groups" } },
};

export default function Page() {
  return <GroupsPage lang="en" />;
}
