import { headers } from "next/headers";
import { Workspace } from "@/components/Workspace";
import { hubOrigin } from "@/lib/server/hub";

export default async function Page() {
  // The address of the hub is read at each visit, not when the app is built.
  await headers();
  return <Workspace hub={hubOrigin()} />;
}
