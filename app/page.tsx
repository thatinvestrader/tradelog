import { getTrades } from "./actions";
import { createClient } from "@/lib/supabase";
import { redirect } from "next/navigation";
import TradingJournal from "@/components/TradingJournal";

export default async function Home() {
  // Check auth — redirect to login if not signed in
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  // If you want to require login, uncomment:
  // if (!user) redirect("/login");

  const trades = await getTrades();

  return <TradingJournal initialTrades={trades} />;
}
