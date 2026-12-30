import { Workspace } from "@/components/Workspace";
import { hubOrigin } from "@/settings";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Workspace host={(await searchParams).embed === "1" ? hubOrigin() : null} />;
}
