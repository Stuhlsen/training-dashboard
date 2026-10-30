/* ============================================================
   CORE/CONTACT.JS — Validierung des öffentlichen Kontaktformulars
   (Fahrplan 42 E4b, kein DOM). Die Grenzen spiegeln die check-Constraints
   der Tabelle contact_messages (Migration 0082) — die DB bleibt die
   verbindliche Grenze, das Formular meldet nur früher und freundlicher.
   ============================================================ */

/** Grenzen, identisch zu den check-Constraints in Migration 0082. */
export const CONTACT_LIMITS = Object.freeze({
  name: 80,
  email: 254,
  messageMin: 10,
  messageMax: 2000,
});

/** Themen zur Auswahl, damit beim Auswerten sofort klar ist, worum es geht.
 *  Die Kennungen spiegeln die check-Constraints (contact_messages.topic,
 *  Migration 0082; feedback.topic, Migration 0083). */
export const CONTACT_TOPICS = Object.freeze([
  { id: "frage", label: "Frage" },
  { id: "fehler", label: "Fehler melden" },
  { id: "idee", label: "Idee" },
  { id: "datenschutz", label: "Datenschutz / Löschung" },
  { id: "sonstiges", label: "Sonstiges" },
]);

/** Feedback landet nach Freigabe öffentlich auf der Pinnwand — Datenschutz-/
 *  Löschanfragen gehören deshalb nur ins nicht-öffentliche Kontaktformular. */
export const FEEDBACK_TOPICS = Object.freeze(CONTACT_TOPICS.filter((t) => t.id !== "datenschutz"));

/** Lesbarer Name zu einer Themen-Kennung (unbekannte Kennung bleibt sichtbar).
 *  @param {string} id @returns {string} */
export function topicLabel(id) {
  return CONTACT_TOPICS.find((t) => t.id === id)?.label ?? id;
}

// Gleiches Muster wie waitlist (Migration 0054) und contact_messages.
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$/;

/**
 * @typedef {Object} ContactInput
 * @property {string} [name] optional
 * @property {string} [email] für die Antwort
 * @property {string} [topic] Kennung aus CONTACT_TOPICS
 * @property {string} [message]
 * @property {string} [website] Honeypot — echte Menschen sehen das Feld nicht
 *
 * @typedef {Object} ContactValidation
 * @property {boolean} ok gültig und kein Spam → darf gesendet werden
 * @property {boolean} spam Honeypot ausgefüllt → still verwerfen, nichts senden
 * @property {{ name?: string, email?: string, topic?: string, message?: string }} errors
 * @property {{ name: string|null, email: string, topic: string, message: string }} value getrimmt, E-Mail kleingeschrieben
 */

/**
 * Prüft und normalisiert die Formulareingaben.
 * @param {ContactInput} input
 * @returns {ContactValidation}
 */
export function validateContact(input) {
  const name = (input.name ?? "").trim();
  const email = (input.email ?? "").trim().toLowerCase();
  const message = (input.message ?? "").trim();
  const topic = input.topic ?? "";
  const spam = (input.website ?? "").trim() !== "";

  /** @type {ContactValidation["errors"]} */
  const errors = {};
  if (spam) {
    return { ok: false, spam: true, errors, value: { name: name || null, email, topic, message } };
  }
  if (!CONTACT_TOPICS.some((t) => t.id === topic)) {
    errors.topic = "Bitte ein Thema wählen.";
  }

  if (name.length > CONTACT_LIMITS.name) {
    errors.name = `Der Name darf höchstens ${CONTACT_LIMITS.name} Zeichen lang sein.`;
  }
  if (!email || email.length > CONTACT_LIMITS.email || !EMAIL_PATTERN.test(email)) {
    errors.email = "Bitte eine gültige E-Mail-Adresse angeben, damit ich antworten kann.";
  }
  if (message.length < CONTACT_LIMITS.messageMin) {
    errors.message = `Die Nachricht braucht mindestens ${CONTACT_LIMITS.messageMin} Zeichen.`;
  } else if (message.length > CONTACT_LIMITS.messageMax) {
    errors.message = `Die Nachricht darf höchstens ${CONTACT_LIMITS.messageMax} Zeichen lang sein.`;
  }

  return {
    ok: Object.keys(errors).length === 0,
    spam: false,
    errors,
    value: { name: name || null, email, topic, message },
  };
}
