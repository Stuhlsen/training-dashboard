import { describe, it, expect } from "vitest";
import { IMPRINT_FIELDS, resolveImprint } from "./imprint.js";

const full = { name: "Demo Betreiber", street: "Musterweg 1", city: "12345 Musterstadt", email: "betreiber@example.invalid" };

describe("resolveImprint", () => {
  it("meldet vollständig, wenn alle vier Angaben da sind", () => {
    const result = resolveImprint(full);
    expect(result.complete).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.values).toEqual(full);
  });

  it("meldet jede fehlende Angabe einzeln", () => {
    const result = resolveImprint({ name: "Demo Betreiber", email: "betreiber@example.invalid" });
    expect(result.complete).toBe(false);
    expect(result.missing).toEqual(["street", "city"]);
  });

  it("zählt leere und nur aus Leerzeichen bestehende Werte als fehlend", () => {
    const result = resolveImprint({ ...full, name: "", city: "   " });
    expect(result.missing).toEqual(["name", "city"]);
  });

  it("schneidet Leerzeichen an den Rändern ab", () => {
    const result = resolveImprint({ ...full, street: "  Musterweg 1  " });
    expect(result.values.street).toBe("Musterweg 1");
  });

  it("verträgt fehlende oder falsch getypte Eingaben", () => {
    for (const raw of [undefined, null, "text", 42, []]) {
      const result = resolveImprint(raw);
      expect(result.complete).toBe(false);
      expect(result.missing).toEqual(IMPRINT_FIELDS);
    }
  });

  it("ignoriert Werte, die keine Texte sind", () => {
    const result = resolveImprint({ ...full, name: 7, email: { x: 1 } });
    expect(result.missing).toEqual(["name", "email"]);
  });

  it("kennt keine Telefonnummer", () => {
    expect(IMPRINT_FIELDS).toEqual(["name", "street", "city", "email"]);
  });
});
