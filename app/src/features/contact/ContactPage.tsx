/* ============================================================
   FEATURES/CONTACT/CONTACTPAGE.TSX — Öffentliches Kontaktformular
   (Fahrplan 42 E4b). Route /kontakt, ohne Login. Zweiter schneller
   Kontaktweg fürs Impressum (§ 5 DDG). Die Nachricht geht an den Betreiber,
   nicht auf die Feedback-Pinnwand.

   Missbrauchsschutz ohne Tracking: Honeypot-Feld "website" (für Menschen
   unsichtbar; ist es gefüllt, tut die Seite so, als wäre alles gut, und
   sendet nichts) plus serverseitiges Limit (Migration 0082).
   ============================================================ */

import { useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { submitContactMessage } from "../../api/supabase/contact";
import { GlassCard } from "../../components/GlassCard";
import { CONTACT_LIMITS, CONTACT_TOPICS, validateContact } from "../../core/contact.js";

const LABEL_STYLE: CSSProperties = {
  display: "block",
  fontFamily: "var(--font-mono)",
  fontSize: ".62rem",
  textTransform: "uppercase",
  letterSpacing: ".06em",
  color: "var(--ink-3)",
};

const INPUT_STYLE: CSSProperties = {
  background: "rgba(255,255,255,.04)",
  border: "1px solid var(--hair)",
  borderRadius: "var(--radius-sm)",
  padding: "9px 11px",
  color: "var(--ink)",
  font: "inherit",
  fontSize: ".9rem",
  width: "100%",
  marginTop: 4,
};

const ERROR_STYLE: CSSProperties = {
  margin: "4px 0 0",
  color: "var(--danger)",
  fontFamily: "var(--font-mono)",
  fontSize: ".62rem",
};

const HINT_STYLE: CSSProperties = {
  margin: 0,
  fontSize: ".78rem",
  lineHeight: 1.5,
  color: "var(--ink-3)",
};

/** Für Menschen unsichtbar und nicht per Tab erreichbar, für Bots ein normales Feld. */
const HONEYPOT_STYLE: CSSProperties = {
  position: "absolute",
  left: "-10000px",
  width: 1,
  height: 1,
  overflow: "hidden",
};

type FieldErrors = { name?: string; email?: string; topic?: string; message?: string };

export function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(CONTACT_TOPICS[0].id);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    const check = validateContact({ name, email, topic, message, website });
    if (check.spam) {
      // Bot: nichts senden, aber keine Hinweise geben.
      setSent(true);
      return;
    }
    setFieldErrors(check.errors);
    if (!check.ok) return;

    setIsPending(true);
    const result = await submitContactMessage(check.value);
    setIsPending(false);
    if (!result.ok) {
      setSubmitError(
        result.error.code === "VALIDATION"
          ? result.error.message
          : "Das hat gerade nicht geklappt. Bitte versuch es später noch einmal.",
      );
      return;
    }
    setSent(true);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <GlassCard variant="strong" radius="var(--radius-xl)" style={{ width: "100%", maxWidth: 520, padding: "36px 32px" }}>
        <Link
          to="/"
          style={{
            display: "inline-block",
            marginBottom: 16,
            fontFamily: "var(--font-mono)",
            fontSize: ".72rem",
            color: "var(--ink-3)",
            textDecoration: "none",
          }}
        >
          ← Zur Startseite
        </Link>
        <h1
          style={{
            margin: "0 0 8px",
            fontFamily: "var(--font-disp)",
            fontSize: "1.6rem",
            fontWeight: 600,
            color: "var(--ink)",
          }}
        >
          Kontakt
        </h1>

        {sent ? (
          <p role="status" style={{ margin: "16px 0 0", fontSize: ".92rem", lineHeight: 1.5, color: "var(--ink-2)" }}>
            Danke, deine Nachricht ist angekommen. Ich melde mich per E-Mail bei dir.
          </p>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} noValidate style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <p style={HINT_STYLE}>
              Schreib mir, wenn du eine Frage oder ein Anliegen hast. Ich antworte per E-Mail.
            </p>

            <label style={LABEL_STYLE}>
              Name (optional)
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                maxLength={CONTACT_LIMITS.name}
                disabled={isPending}
                style={INPUT_STYLE}
              />
              {fieldErrors.name && <p role="alert" style={ERROR_STYLE}>{fieldErrors.name}</p>}
            </label>

            <label style={LABEL_STYLE}>
              E-Mail (für die Antwort)
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                maxLength={CONTACT_LIMITS.email}
                required
                disabled={isPending}
                style={INPUT_STYLE}
              />
              {fieldErrors.email && <p role="alert" style={ERROR_STYLE}>{fieldErrors.email}</p>}
            </label>

            <label style={LABEL_STYLE}>
              Thema
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={isPending}
                style={INPUT_STYLE}
              >
                {CONTACT_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              {fieldErrors.topic && <p role="alert" style={ERROR_STYLE}>{fieldErrors.topic}</p>}
            </label>

            <label style={LABEL_STYLE}>
              Nachricht
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={CONTACT_LIMITS.messageMax}
                required
                disabled={isPending}
                style={{ ...INPUT_STYLE, minHeight: 140, resize: "vertical" }}
              />
              {fieldErrors.message && <p role="alert" style={ERROR_STYLE}>{fieldErrors.message}</p>}
            </label>

            <div style={HONEYPOT_STYLE} aria-hidden="true">
              <label>
                Bitte leer lassen
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </label>
            </div>

            <p style={HINT_STYLE}>
              Deine Angaben nutze ich nur, um dir zu antworten. Sie werden nach 90 Tagen gelöscht. Mehr dazu in der{" "}
              <Link to="/datenschutz" style={{ color: "var(--ink-2)" }}>
                Datenschutzerklärung
              </Link>
              .
            </p>

            {submitError && <p role="alert" style={ERROR_STYLE}>{submitError}</p>}

            <button
              type="submit"
              disabled={isPending}
              style={{
                alignSelf: "flex-start",
                padding: "9px 18px",
                borderRadius: "var(--pill)",
                border: "none",
                background: "var(--ss)",
                color: "var(--surface-page)",
                fontWeight: 600,
                cursor: isPending ? "default" : "pointer",
                opacity: isPending ? 0.7 : 1,
              }}
            >
              {isPending ? "Sendet …" : "Nachricht senden"}
            </button>
          </form>
        )}
      </GlassCard>
    </div>
  );
}
