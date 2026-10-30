import { supabase, getAuthedClient } from "./client";
import type { Result } from "../types";

const NOT_CONFIGURED = { code: "UNKNOWN" as const, message: "Supabase nicht konfiguriert" };

/** Fehlermeldung des BEFORE-INSERT-Triggers (Migration 0082), wenn das
 *  Limit pro Stunde bzw. je E-Mail und Tag erreicht ist. */
const RATE_LIMIT_MARKER = "contact_rate_limit";

export interface ContactMessage {
  id: string;
  name: string | null;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface ContactMessageInput {
  name: string | null;
  email: string;
  topic: string;
  message: string;
}

/** Schickt eine Nachricht aus dem öffentlichen Kontaktformular an
 *  `contact_messages` (Migration 0082, Fahrplan 42 E4b). Nur anon-Insert auf
 *  name/email/message, ohne Rückgabe-Zeile (anon darf nicht lesen). Wer
 *  eingeloggt ist, schreibt über die Session; die Policy deckt beide Rollen ab.
 *  Ein erreichtes Limit kommt als VALIDATION mit freundlicher Meldung zurück. */
export async function submitContactMessage(input: ContactMessageInput): Promise<Result> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const client = (await getAuthedClient()) ?? supabase;
  const { error } = await client
    .from("contact_messages")
    .insert({ name: input.name, email: input.email, topic: input.topic, message: input.message });
  if (!error) return { ok: true };
  if (error.message.includes(RATE_LIMIT_MARKER)) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Gerade sind zu viele Nachrichten eingegangen. Bitte versuch es später noch einmal.",
      },
    };
  }
  return { ok: false, error: { code: "UNKNOWN", message: error.message } };
}

interface ContactRow {
  id: string;
  name: string | null;
  email: string;
  topic: string;
  message: string;
  created_at: string;
}

/** Admin-Lesepfad: alle Nachrichten, neueste zuerst. RLS lässt nur Admins lesen;
 *  für alle anderen kommt eine leere Liste zurück. */
export async function fetchContactMessages(): Promise<Result<{ messages: ContactMessage[] }>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const client = (await getAuthedClient()) ?? supabase;
  const { data, error } = await client
    .from("contact_messages")
    .select("id, name, email, topic, message, created_at")
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: { code: "UNKNOWN", message: error.message } };
  const rows = (data ?? []) as ContactRow[];
  return {
    ok: true,
    messages: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      topic: r.topic,
      message: r.message,
      createdAt: r.created_at,
    })),
  };
}

/** Admin: eine Nachricht löschen. */
export async function deleteContactMessage(id: string): Promise<Result> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const client = (await getAuthedClient()) ?? supabase;
  const { error } = await client.from("contact_messages").delete().eq("id", id);
  if (error) return { ok: false, error: { code: "UNKNOWN", message: error.message } };
  return { ok: true };
}
