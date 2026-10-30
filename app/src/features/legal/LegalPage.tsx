import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { GlassCard } from "../../components/GlassCard";
import "./legal.css";

/** Rahmen für Impressum und Datenschutzerklärung (öffentlich, ohne Login). */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal-page">
      <GlassCard variant="strong" radius="var(--radius-xl)" className="legal-card">
        <Link to="/" className="legal-back">
          ← Zur Startseite
        </Link>
        <h1>{title}</h1>
        {children}
      </GlassCard>
    </div>
  );
}
