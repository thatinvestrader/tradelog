import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

export type Trade = {
  id: string;
  user_id: string;
  symbol: string;
  side: "LONG" | "SHORT";
  entry_price: number;
  exit_price: number;
  quantity: number;
  date: string;
  notes: string;
  tags: string[];
  created_at: string;
  updated_at: string;
};

export type TradeInsert = Omit<Trade, "id" | "user_id" | "created_at" | "updated_at">;
