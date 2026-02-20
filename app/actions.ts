"use server";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import type { TradeInsert } from "@/lib/supabase";

function createClient() {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) { return cookieStore.get(name)?.value; },
        set(name: string, value: string, options: Record<string, unknown>) { cookieStore.set({ name, value, ...options }); },
        remove(name: string, options: Record<string, unknown>) { cookieStore.set({ name, value: "", ...options }); },
      },
    }
  );
}

// ── GET all trades for current user ──────────────────────
export async function getTrades() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("trades")
    .select("*")
    .eq("user_id", user.id)
    .order("date", { ascending: false });

  if (error) { console.error("getTrades error:", error); return []; }
  return data ?? [];
}

// ── ADD a trade ───────────────────────────────────────────
export async function addTrade(trade: TradeInsert) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const { error } = await supabase.from("trades").insert({
    ...trade,
    user_id: user.id,
  });

  if (error) throw new Error(error.message);
  revalidatePath("/");
}

// ── UPDATE a trade ────────────────────────────────────────
export async function updateTrade(id: string, trade: TradeInsert) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const { error } = await supabase
    .from("trades")
    .update(trade)
    .eq("id", id)
    .eq("user_id", user.id); // extra safety: only update own trades

  if (error) throw new Error(error.message);
  revalidatePath("/");
}

// ── DELETE a trade ────────────────────────────────────────
export async function deleteTrade(id: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const { error } = await supabase
    .from("trades")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) throw new Error(error.message);
  revalidatePath("/");
}

// ── AI Coach proxy (keeps API key server-side) ────────────
export async function askAiCoach(messages: { role: string; content: string }[], stats: string) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: `You are a sharp trading coach. ${stats} Be direct and actionable.`,
      messages,
    }),
  });

  const data = await res.json();
  return data.content?.[0]?.text ?? "No response.";
}
