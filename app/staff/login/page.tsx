import type { Metadata } from "next";
import { groupesMetadata } from "../groupes/metadata";
import LoginForm from "./LoginForm";

// Where to go once the code is entered. Fixed list: never an address taken from the link.
const NEXT: Record<string, string> = { groupe: "/staff/groupes/nouvelle", demandes: "/staff/groupes" };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

async function destination({ searchParams }: Props): Promise<string | undefined> {
  const { next } = await searchParams;
  return typeof next === "string" && Object.hasOwn(NEXT, next) ? NEXT[next] : undefined;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return (await destination(props)) ? groupesMetadata : {};
}

export default async function LoginPage(props: Props) {
  const next = await destination(props);
  return <LoginForm next={next ?? "/staff"} title={next ? "Groupes 552" : "Réservations"} />;
}
