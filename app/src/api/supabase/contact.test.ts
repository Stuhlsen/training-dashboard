/* Tests: api/supabase/contact.ts — Fahrplan 42 E4b */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const { submitContactMessage } = await import("./contact");

const input = { name: "Jo", email: "jo@example.com", topic: "frage", message: "Eine Testnachricht." };

describe("submitContactMessage", () => {
  it("fügt genau name, email, topic und message ein", async () => {
    let payload: Record<string, unknown> = {};
    fakeClient.handlers.contact_messages = (calls) => {
      payload = calls.payload as Record<string, unknown>;
      return { data: null, error: null };
    };
    const result = await submitContactMessage(input);
    expect(result).toEqual({ ok: true });
    expect(payload).toEqual(input);
  });

  it("übersetzt das Datenbank-Limit in eine freundliche VALIDATION-Meldung", async () => {
    fakeClient.handlers.contact_messages = () => ({ data: null, error: { message: "contact_rate_limit" } });
    const result = await submitContactMessage(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.message).toContain("später");
    }
  });

  it("gibt andere Fehler als UNKNOWN weiter", async () => {
    fakeClient.handlers.contact_messages = () => ({ data: null, error: { message: "boom" } });
    const result = await submitContactMessage(input);
    expect(result).toEqual({ ok: false, error: { code: "UNKNOWN", message: "boom" } });
  });
});
