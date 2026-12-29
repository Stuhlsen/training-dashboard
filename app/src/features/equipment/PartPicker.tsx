import { useState } from "react";
import { useCatalogParts } from "../../api/hooks/useEquipmentCare";
import type { CatalogPart } from "../../api/supabase/part-catalog";
import { BOX_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { partSubtitle, searchCatalog, type PartChoice } from "./equipment-view-model";
import { TextField } from "./form-fields";

const MAX_HITS = 8;

interface PartPickerProps {
  form: PartChoice;
  /** Beim Tausch gegen ein anderes Modell muss es eins sein. */
  isRequired?: boolean;
  onChange: (patch: Partial<PartChoice>) => void;
}

/** Marke und Modell: erst in der gemeinsamen Liste suchen, sonst selbst
 *  eintragen (= Platzhalter, V1b). */
export function PartPicker({ form, isRequired, onChange }: PartPickerProps) {
  const [isManual, setIsManual] = useState(!form.catalogId && !!form.brand);
  const { parts, isLoading, isError } = useCatalogParts(form.partType);
  const hits = searchCatalog(parts, form.query).slice(0, MAX_HITS);
  const choose = ({ id, brand, model, variant }: CatalogPart) => onChange({ catalogId: id, brand, model, variant, query: "" });

  if (form.catalogId) {
    return (
      <div style={{ ...BOX_STYLE, ...ROW_STYLE, justifyContent: "space-between" }}>
        <span style={TEXT_STYLE}>{partSubtitle(form)}</span>
        <button
          type="button"
          style={GHOST_BUTTON_STYLE}
          onClick={() => onChange({ catalogId: null, brand: "", model: "", variant: "" })}
        >
          Anderes wählen
        </button>
      </div>
    );
  }
  if (isManual) {
    return (
      <div style={{ ...BOX_STYLE, ...STACK_STYLE }}>
        <TextField label="Marke" value={form.brand} onChange={(brand) => onChange({ brand })} />
        <TextField label="Modell" value={form.model} onChange={(model) => onChange({ model })} />
        <TextField label="Größe oder Ausführung (freiwillig)" value={form.variant} onChange={(variant) => onChange({ variant })} />
        <p style={{ ...META_STYLE, margin: 0 }}>Wir zählen es ab sofort mit. In die gemeinsame Liste kommt es später.</p>
        <button
          type="button"
          style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }}
          onClick={() => {
            setIsManual(false);
            onChange({ brand: "", model: "", variant: "" });
          }}
        >
          Doch in der Liste suchen
        </button>
      </div>
    );
  }
  return (
    <div style={{ ...BOX_STYLE, ...STACK_STYLE }}>
      <TextField label={`Marke und Modell suchen${isRequired ? "" : " (freiwillig)"}`} value={form.query} onChange={(query) => onChange({ query })} />
      {isLoading && <p style={META_STYLE}>Lade Liste …</p>}
      {isError && <p style={META_STYLE}>Die Liste lädt gerade nicht. Du kannst das Teil selbst eintragen.</p>}
      {hits.map((hit) => (
        <button key={hit.id} type="button" style={{ ...GHOST_BUTTON_STYLE, textAlign: "left" }} onClick={() => choose(hit)}>
          {partSubtitle(hit)}
        </button>
      ))}
      {!isLoading && !isError && hits.length === 0 && <p style={{ ...META_STYLE, margin: 0 }}>Kein Treffer in der Liste.</p>}
      <button
        type="button"
        style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }}
        onClick={() => {
          setIsManual(true);
          onChange({ query: "" });
        }}
      >
        Selbst eintragen
      </button>
    </div>
  );
}
