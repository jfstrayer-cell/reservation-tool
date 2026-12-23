import type { Metadata } from "next";

// Home-screen icon of the group form on the restaurant's tablet (« Groupes 552 »).
export const groupesMetadata: Metadata = {
  title: "Groupes 552 — Les Oiseaux",
  manifest: "/groupes.webmanifest",
  icons: { icon: "/icons/groupes-48.png", apple: "/icons/groupes-apple-180.png" },
  appleWebApp: { title: "Groupes 552", capable: true },
};
