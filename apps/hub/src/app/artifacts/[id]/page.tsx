import { ArtifactPage } from "@/components/ArtifactPage";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  return <ArtifactPage id={(await params).id} asked={Number((await searchParams).v)} parcelAgent={config.parcel()} />;
}
