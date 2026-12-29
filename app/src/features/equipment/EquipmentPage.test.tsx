/* Tests: Ausrüstungs-Tab — Sichtbarkeit, Rad-Assistent, Verschieben, Nachfragen (Fahrplan 35 E4). */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import { evaluateEquipment } from "../../core/equipment-overview.js";

const TODAY = "2026-12-29";
let canSee = true;
let isAdmin = false;
let equipment: Equipment[] = [];
let rides: object[] | null = [];
let intervals: object[] = [];
const overviewSpy = vi.fn();
const save = vi.fn(async (_setup: EquipmentSetup) => ({ ok: true }));
const makeDefault = vi.fn(async () => ({ ok: true }));
const createInterval = vi.fn(async (_input: object) => ({ ok: true }));
const adopt = vi.fn(async (_parts: Equipment[]) => ({ ok: false, error: { message: "RLS" } }));
let placeholders: Equipment[] = [];
const updateInterval = vi.fn(async (_id: string, _patch: object) => ({ ok: true }));

vi.mock("../../api/hooks/useActiveAthlete", () => ({ useActiveAthlete: () => ({ activeAthleteId: "athlete1" }) }));
vi.mock("../../api/hooks/useSession", () => ({ useIsAdmin: () => isAdmin }));
vi.mock("../../hooks/useEquipmentAccess", () => ({ useEquipmentAccess: () => ({ canSee, isLoading: false }) }));
vi.mock("../../hooks/useEquipmentOverview", () => ({
  useEquipmentOverview: () => {
    overviewSpy();
    const input = { equipment, intervals, entries: [], rides, todayISO: TODAY } as unknown as Parameters<typeof evaluateEquipment>[0];
    return { ...evaluateEquipment(input), equipment, rides, todayISO: TODAY, isLoading: false, isError: false, ridesLoading: false };
  },
}));
vi.mock("../../api/hooks/useEquipment", () => ({ useOwnEquipment: () => ({ update: vi.fn(), remove: vi.fn() }) }));
vi.mock("../../api/hooks/useEquipmentCare", () => ({
  useEquipmentSetup: () => ({ save, makeDefault }),
  useOwnIntervals: () => ({ create: createInterval, update: updateInterval, remove: vi.fn() }),
  useCatalogParts: () => ({ parts: [], isLoading: false, isError: false }),
  usePlaceholderParts: () => ({ parts: placeholders, isError: false, isPending: false, adopt }),
}));

const { EquipmentPage } = await import("./EquipmentPage");

const item = (over: Partial<Equipment>) =>
  ({ brand: null, model: null, variant: null, catalogId: null, parentId: null, startKm: 0, isDefault: false, retiredAt: null, ...over }) as Equipment;
const bike = item({ id: "b", kind: "bike", name: "Altes Rad", bikeType: "gravel", isDefault: true, installedAt: "2026-01-01" });
const chain = item({ id: "c", kind: "part", partType: "chain", name: "Kette", parentId: "b", installedAt: "2026-01-01" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  // jsdom kennt <dialog>.showModal nicht.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  canSee = true;
  isAdmin = false;
  equipment = [];
  rides = [];
  intervals = [];
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EquipmentPage", () => {
  it("fremde Ansicht: zeigt und lädt nichts", () => {
    canSee = false;
    equipment = [bike];
    render(<EquipmentPage />);
    expect(screen.queryByText("Altes Rad")).toBeNull();
    expect(overviewSpy).not.toHaveBeenCalled();
  });

  it("Rad anlegen: Fehler hält auf, am Ende wird alles auf einmal gespeichert", async () => {
    render(<EquipmentPage />);
    fireEvent.click(button("Rad anlegen"));
    fireEvent.click(button("Weiter"));
    expect(screen.getByText("Bitte gib dem Rad einen Namen.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Neues Rad" } });
    fireEvent.change(screen.getByLabelText("Gekauft am"), { target: { value: "2026-02-01" } });
    fireEvent.click(button("Weiter"));
    fireEvent.click(screen.getByLabelText("Wachs"));
    fireEvent.click(screen.getByLabelText("Schlauch"));
    fireEvent.click(screen.getByLabelText("Elektronisch"));
    fireEvent.click(button("Weiter"));
    fireEvent.click(button("Weiter"));
    expect(screen.getByText("Kette messen")).toBeTruthy();
    fireEvent.click(button("Speichern"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [setup] = save.mock.calls[0];
    expect(setup.device).toMatchObject({ name: "Neues Rad", isDefault: true, tireSetup: "tube" });
    expect(setup.parts.map((p) => p.partType)).toContain("chain");
  });

  it("fragt vor dem Schließen nur bei ungespeicherten Eingaben", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<EquipmentPage />);
    fireEvent.click(button("Rad anlegen"));
    fireEvent.click(button("Schließen"));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(button("Rad anlegen"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    fireEvent.click(button("Schließen"));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("verschiebt ein fälliges Intervall", async () => {
    equipment = [bike, chain];
    rides = [{ activityId: "1", date: "2026-02-01", km: 250, sport: "ride" }];
    intervals = [{ id: "i", equipmentId: "c", task: "lubricate", taskLabel: null, basis: "km", value: 200 }];
    render(<EquipmentPage />);
    expect(screen.getByText("1 Teil fällig")).toBeTruthy();
    fireEvent.click(button("Wartungsplan: Kette"));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Verschieben" }));
    fireEvent.click(dialog.getByRole("button", { name: "+100 km" }));
    await waitFor(() => expect(updateInterval).toHaveBeenCalledWith("i", expect.objectContaining({ postponedExtraKm: 150 })));
  });

  it("Standardrad wechseln: erst der Hinweis, dann der Wechsel", () => {
    equipment = [bike, item({ id: "n", kind: "bike", name: "Zweites", bikeType: "road" })];
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    render(<EquipmentPage />);
    fireEvent.click(button("Als Standardrad"));
    expect(confirm.mock.calls[0][0]).toContain("Alle bisherigen Fahrten");
    expect(makeDefault).not.toHaveBeenCalled();
    fireEvent.click(button("Als Standardrad"));
    expect(makeDefault).toHaveBeenCalledWith("b", "n");
  });

  it("Rad ohne Teile: erst einrichten, einzelne Teile gibt es danach", () => {
    equipment = [bike];
    render(<EquipmentPage />);
    expect(screen.queryByRole("button", { name: "Teil hinzufügen" })).toBeNull();
    fireEvent.click(button("Rad einrichten"));
    expect(screen.getByText("Schritt 1 von 4: Dein Rad")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Altes Rad");
  });

  it("Teil suchen: Absenden mit offener Suche speichert nicht", async () => {
    equipment = [bike, chain];
    render(<EquipmentPage />);
    fireEvent.click(button("Teil hinzufügen"));
    fireEvent.change(screen.getByLabelText(/suchen/), { target: { value: "Demo" } });
    fireEvent.click(button("Speichern"));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(button("Selbst eintragen"));
    fireEvent.change(screen.getByLabelText("Marke"), { target: { value: "Demo" } });
    fireEvent.change(screen.getByLabelText("Modell"), { target: { value: "Eins" } });
    fireEvent.click(button("Speichern"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].parts[0]).toMatchObject({ brand: "Demo", model: "Eins", catalogId: null });
  });

  it("legt eine eigene Erinnerung an", async () => {
    equipment = [bike, chain];
    render(<EquipmentPage />);
    fireEvent.click(button("Wartungsplan: Kette"));
    fireEvent.click(button("Erinnerung hinzufügen"));
    fireEvent.change(screen.getByLabelText("Alle"), { target: { value: "1.000" } });
    fireEvent.click(button("Speichern"));
    expect(createInterval).not.toHaveBeenCalled(); // Beschreibung fehlt noch
    fireEvent.change(screen.getByLabelText("Beschreibung"), { target: { value: "Kettenschloss prüfen" } });
    fireEvent.click(button("Speichern"));
    await waitFor(() =>
      expect(createInterval).toHaveBeenCalledWith({
        equipmentId: "c",
        task: "custom",
        taskLabel: "Kettenschloss prüfen",
        basis: "km",
        value: 1000,
        source: "custom",
      }),
    );
  });

  it("Rolle: anderes Rad darauf stellen fragt vorher nach", async () => {
    const trainer = item({ id: "t", kind: "trainer", name: "Rolle", trainerType: "direct_drive", mountedBikeId: "b", installedAt: "2026-01-01" });
    equipment = [bike, item({ id: "n", kind: "bike", name: "Zweites", bikeType: "road" }), trainer];
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    render(<EquipmentPage />);
    fireEvent.click(button("Gerät ändern"));
    fireEvent.change(screen.getByLabelText("Welches Rad steht darauf?"), { target: { value: "n" } });
    fireEvent.click(button("Speichern"));
    expect(confirm.mock.calls[0][0]).toContain("Alle bisherigen Fahrten auf dieser Rolle");
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(button("Speichern"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].device).toMatchObject({ mountedBikeId: "n" });
  });

  it("Admin: gleiche Platzhalter gehen zusammen in die Liste, Fehler werden gezeigt", async () => {
    const part = (id: string) => item({ id, kind: "part", partType: "saddle", name: "Sattel", brand: "Demo", model: "Eins" });
    placeholders = [part("x"), part("y")];
    const { rerender } = render(<EquipmentPage />);
    expect(screen.queryByText(/in der Liste fehlen/)).toBeNull();
    isAdmin = true;
    rerender(<EquipmentPage />);
    fireEvent.click(button("In die Liste aufnehmen"));
    expect(adopt.mock.calls[0][0].map((p) => p.id)).toEqual(["x", "y"]);
    expect(await screen.findByText(/nicht geklappt: RLS/)).toBeTruthy();
  });

  it("ohne Fahrten steht ein Hinweis statt eines Stands", () => {
    equipment = [bike, chain];
    rides = null;
    render(<EquipmentPage />);
    expect(screen.getByText(/Fahrten laden gerade nicht/)).toBeTruthy();
    expect(screen.queryByText(/fällig/)).toBeNull();
  });
});
