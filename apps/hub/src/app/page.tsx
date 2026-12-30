import { ChatPage } from "@/components/ChatPage";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function Page() {
  return <ChatPage parcelAgent={config.parcel()} invoicesAgent={config.invoices()} />;
}
