import { describe, it, expect } from "vitest";
import { CONTACT_LIMITS, CONTACT_TOPICS, FEEDBACK_TOPICS, topicLabel, validateContact } from "./contact.js";

const valid = { name: "Jo", email: "jo@example.com", topic: "frage", message: "Hallo, ich habe eine Frage." };

describe("Themen", () => {
  it("bietet für den Kontakt fünf Themen an, Datenschutz/Löschung eingeschlossen", () => {
    expect(CONTACT_TOPICS.map((t) => t.id)).toEqual(["frage", "fehler", "idee", "datenschutz", "sonstiges"]);
  });

  it("lässt Datenschutz/Löschung im öffentlichen Feedback weg", () => {
    expect(FEEDBACK_TOPICS.map((t) => t.id)).toEqual(["frage", "fehler", "idee", "sonstiges"]);
  });

  it("liefert zu jeder Kennung den lesbaren Namen und fällt sonst auf die Kennung zurück", () => {
    expect(topicLabel("fehler")).toBe("Fehler melden");
    expect(topicLabel("unbekannt")).toBe("unbekannt");
  });
});

describe("validateContact", () => {
  it("akzeptiert gültige Eingaben und trimmt sie", () => {
    const r = validateContact({ name: "  Jo ", email: " Jo@Example.com ", topic: "idee", message: "  Hallo, eine Frage.  " });
    expect(r.ok).toBe(true);
    expect(r.spam).toBe(false);
    expect(r.value).toEqual({ name: "Jo", email: "jo@example.com", topic: "idee", message: "Hallo, eine Frage." });
  });

  it("verlangt ein bekanntes Thema", () => {
    expect(validateContact({ ...valid, topic: "" }).errors.topic).toBeTruthy();
    expect(validateContact({ ...valid, topic: "werbung" }).errors.topic).toBeTruthy();
    expect(validateContact({ ...valid, topic: undefined }).ok).toBe(false);
  });

  it("macht den Namen optional (leer -> null)", () => {
    const r = validateContact({ ...valid, name: "   " });
    expect(r.ok).toBe(true);
    expect(r.value.name).toBeNull();
    expect(validateContact({ email: valid.email, message: valid.message }).value.name).toBeNull();
  });

  it("lehnt fehlende oder ungültige E-Mail ab", () => {
    expect(validateContact({ ...valid, email: "" }).errors.email).toBeTruthy();
    expect(validateContact({ ...valid, email: "kein-at-zeichen" }).errors.email).toBeTruthy();
    expect(validateContact({ ...valid, email: "a@b" }).errors.email).toBeTruthy();
  });

  it("lehnt zu lange E-Mail ab", () => {
    const long = `${"a".repeat(CONTACT_LIMITS.email)}@example.com`;
    expect(validateContact({ ...valid, email: long }).errors.email).toBeTruthy();
  });

  it("lehnt zu kurze und zu lange Nachricht ab", () => {
    expect(validateContact({ ...valid, message: "kurz" }).errors.message).toBeTruthy();
    expect(validateContact({ ...valid, message: "x".repeat(CONTACT_LIMITS.messageMax + 1) }).errors.message).toBeTruthy();
    expect(validateContact({ ...valid, message: "x".repeat(CONTACT_LIMITS.messageMax) }).ok).toBe(true);
  });

  it("zählt nur getrimmte Zeichen für die Mindestlänge", () => {
    expect(validateContact({ ...valid, message: "          a         " }).errors.message).toBeTruthy();
  });

  it("lehnt zu langen Namen ab", () => {
    expect(validateContact({ ...valid, name: "n".repeat(CONTACT_LIMITS.name + 1) }).errors.name).toBeTruthy();
  });

  it("erkennt ausgefülltes Honeypot-Feld als Spam, ohne Feldfehler", () => {
    const r = validateContact({ ...valid, website: "http://spam.example" });
    expect(r.spam).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual({});
  });

  it("behandelt leeres Honeypot-Feld als kein Spam", () => {
    expect(validateContact({ ...valid, website: "  " }).spam).toBe(false);
  });
});
