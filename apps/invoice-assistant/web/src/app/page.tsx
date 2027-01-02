import { Workspace } from "@/components/Workspace";
import { hubOrigin } from "@/settings";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { embed } = await searchParams;
  return <Workspace host={embed === "1" || embed === "app" ? hubOrigin() : null} isApp={embed === "app"} />;
}
