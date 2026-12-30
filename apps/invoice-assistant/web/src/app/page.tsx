import { Workspace } from "@/components/Workspace";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Workspace framed={(await searchParams).embed === "1"} />;
}
