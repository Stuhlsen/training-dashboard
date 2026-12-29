import { Link } from "react-router-dom";
import { GHOST_BUTTON_STYLE } from "../equipment/equipment-styles";
import { HEADING_STYLE, SECTION_DESC_STYLE, SECTION_STYLE } from "./section-styles";

/** Die Räder-Verwaltung ist in den Ausrüstungs-Tab gezogen (Fahrplan 35 E4),
 *  hier bleibt nur der Weg dorthin. */
export function BikesSection() {
  return (
    <div style={SECTION_STYLE}>
      <div style={HEADING_STYLE}>Räder</div>
      <p style={SECTION_DESC_STYLE}>Räder, Teile und Wartung findest du jetzt im Tab „Ausrüstung“ in deiner eigenen Ansicht.</p>
      <Link to="/app/equipment" style={{ ...GHOST_BUTTON_STYLE, display: "inline-block" }}>
        Zur Ausrüstung
      </Link>
    </div>
  );
}
