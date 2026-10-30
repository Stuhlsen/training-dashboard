import { Link } from "react-router-dom";
import "./legal.css";

/** Links auf Impressum und Datenschutzerklärung (Fahrplan 42, Q17) — eine
 *  Quelle für Footer, Landingpage und Login. `newTab` für Stellen mit
 *  halbfertigem Formular (Warteliste), damit nichts verloren geht. */
export function LegalLinks({ newTab = false }: { newTab?: boolean }) {
  const target = newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};
  return (
    <span className="legal-links">
      <Link to="/impressum" {...target}>
        Impressum
      </Link>
      <Link to="/datenschutz" {...target}>
        Datenschutz
      </Link>
    </span>
  );
}
