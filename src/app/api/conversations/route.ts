import { respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

export const dynamic = "force-dynamic";
export const GET = () => respond(() => store().conversations());
