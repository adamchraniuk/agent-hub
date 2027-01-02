import { redirect } from "next/navigation";
import { addressIn, appAt } from "@/lib/apps";

interface Props {
  params: Promise<{ app: string; place?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** An address without a known place leads to the first one. */
export default async function Page({ params, searchParams }: Props) {
  const { app, place = [] } = await params;
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
  const at = appAt(`/apps/${app}/${place[0] ?? ""}`, query);
  if (at && (place.length !== 1 || place[0] !== at.place)) redirect(addressIn(at));
  return null;
}
