import { notFound } from "next/navigation";
import { TrailPage } from "@/components/trail/TrailPage";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (kind !== "order" && kind !== "invoice") notFound();
  return <TrailPage key={`${kind} ${id}`} kind={kind} id={id} invoicesAgent={config.invoices()} />;
}
