import { GraphsPage } from "@/components/GraphsPage";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  return <GraphsPage agent={one(query.agent)} source={one(query.source)} />;
}
