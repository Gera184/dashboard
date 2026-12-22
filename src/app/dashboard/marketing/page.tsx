import { requireSession } from "@/lib/auth/session";
import { MarketingView } from "./view";

export default async function MarketingPage() {
  await requireSession();
  return <MarketingView />;
}
