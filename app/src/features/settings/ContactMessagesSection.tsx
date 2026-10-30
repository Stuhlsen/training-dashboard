/* ============================================================
   FEATURES/SETTINGS/CONTACTMESSAGESSECTION.TSX — Admin-Liste der
   Nachrichten aus dem öffentlichen Kontaktformular (Fahrplan 42 E4b).
   Nur für `profile.isAdmin` gemountet (SettingsPage). Jede Nachricht ist
   einzeln löschbar; Nachrichten älter als 90 Tage räumt die Datenbank
   selbst weg (Migration 0082).
   ============================================================ */

import { useState } from "react";
import { useContactMessages } from "../../api/hooks/useContactMessages";
import { topicLabel } from "../../core/contact.js";
import { SECTION_STYLE, ERROR_STYLE, SECTION_DESC_STYLE, HEADING_STYLE } from "./section-styles";

const ACTION_BUTTON_STYLE = {
  padding: "5px 12px",
  borderRadius: "var(--pill)",
  border: "1px solid var(--danger)",
  background: "transparent",
  color: "var(--danger)",
  fontSize: ".68rem",
  cursor: "pointer",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

export function ContactMessagesSection() {
  const { messages, isLoading, error, remove, isRemoving } = useContactMessages(true);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete(id: string) {
    setDeleteError(null);
    const result = await remove(id);
    if (!result.ok) setDeleteError(result.error.message || "Löschen fehlgeschlagen.");
  }

  return (
    <div style={SECTION_STYLE}>
      <h3 style={HEADING_STYLE}>Kontaktnachrichten</h3>
      <p style={SECTION_DESC_STYLE}>
        Aus dem öffentlichen Formular unter /kontakt. Nach 90 Tagen werden sie automatisch gelöscht.
      </p>

      {isLoading && <p style={{ color: "var(--ink-3)", fontSize: ".78rem" }}>Lade …</p>}
      {error && <p style={ERROR_STYLE}>Nachrichten konnten nicht geladen werden.</p>}
      {deleteError && <p style={ERROR_STYLE}>{deleteError}</p>}
      {!isLoading && !error && messages.length === 0 && (
        <p style={{ color: "var(--ink-3)", fontSize: ".78rem" }}>Keine Nachrichten.</p>
      )}

      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.map((m) => (
          <li key={m.id} style={{ borderTop: "1px solid var(--hair)", paddingTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline" }}>
              <span style={{ fontSize: ".8rem", color: "var(--ink)" }}>
                {m.name ? `${m.name} · ` : ""}
                <a href={`mailto:${m.email}`} style={{ color: "var(--ink-2)" }}>{m.email}</a>
              </span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: ".62rem", color: "var(--ink-3)" }}>
                {topicLabel(m.topic)} · {formatDate(m.createdAt)}
              </span>
            </div>
            <p style={{ margin: "6px 0 8px", fontSize: ".82rem", lineHeight: 1.5, color: "var(--ink-2)", whiteSpace: "pre-wrap" }}>
              {m.message}
            </p>
            <button type="button" disabled={isRemoving} onClick={() => void handleDelete(m.id)} style={ACTION_BUTTON_STYLE}>
              Löschen
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
