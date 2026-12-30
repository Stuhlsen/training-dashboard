/* Tests: Ausrüstungs-Tab — Sichtbarkeit, Rad-Assistent, Verschieben, Nachfragen (Fahrplan 35 E4). */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { ServiceDraft } from "../../api/hooks/useServiceBook";
import type { Equipment } from "../../api/supabase/equipment";
import { evaluateEquipment } from "../../core/equipment-overview.js";

const TODAY = "2026-12-29";
let canSee = true;
let isAdmin = false;
let equipment: Equipment[] = [];
let rides: object[] | null = [];
let intervals: object[] = [];
let entries: object[] = [];
let overrides: Record<string, string> = {};
const RECEIPT = { entryId: "e1", createdIds: [], moves: [] };
const saveService = vi.fn(async (_draft: ServiceDraft): Promise<object> => ({ ok: true, receipt: RECEIPT }));
const undo = vi.fn(async (_receipt: object): Promise<object> => ({ ok: true }));
const cancelEntry = vi.fn(async (_id: string, _moves: object[]) => ({ ok: true }));
const updateEntry = vi.fn(async (_id: string, _patch: object) => ({ ok: true }));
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
    const input = { equipment, intervals, entries, rides, overrides, todayISO: TODAY } as unknown as Parameters<typeof evaluateEquipment>[0];
    return { ...evaluateEquipment(input), equipment, intervals, entries, rides, overrides, todayISO: TODAY, isLoading: false, isError: false, ridesLoading: false };
  },
}));
vi.mock("../../api/hooks/useEquipment", () => ({ useOwnEquipment: () => ({ update: vi.fn(), remove: vi.fn() }) }));
vi.mock("../../api/hooks/useEquipmentCare", () => ({
  useEquipmentSetup: () => ({ save, makeDefault }),
  useOwnIntervals: () => ({ create: createInterval, update: updateInterval, remove: vi.fn() }),
  useCatalogParts: () => ({ parts: [], isLoading: false, isError: false }),
  usePlaceholderParts: () => ({ parts: placeholders, isError: false, isPending: false, adopt }),
}));

vi.mock("../../api/hooks/useServiceBook", () => ({
  useServiceBook: () => ({ save: saveService, undo, cancel: cancelEntry, update: updateEntry }),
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
  entries = [];
  overrides = {};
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

  it("Nachfragen sagen, was mit von Hand zugeordneten Fahrten passiert", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    equipment = [bike, item({ id: "r", kind: "bike", name: "Rennrad", bikeType: "road" })];
    overrides = { "1": "r" };
    render(<EquipmentPage />);
    const remove = (name: string) => fireEvent.click(within(screen.getByRole("region", { name })).getByText("Entfernen"));
    remove("Rennrad");
    expect(confirm.mock.lastCall?.[0]).toContain("Fahrten, die du ihm zugeordnet hast, zählen wieder zum Standard.");
    remove("Altes Rad");
    expect(confirm.mock.lastCall?.[0]).not.toContain("zugeordnet");
    fireEvent.click(button("Als Standardrad"));
    expect(confirm.mock.lastCall?.[0]).toContain("Was du im Fahrtenbuch von Hand zugeordnet hast, bleibt.");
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

describe("Servicebuch", () => {
  const lube = { id: "i", equipmentId: "c", task: "lubricate", taskLabel: null, basis: "km", value: 200, source: "default" };
  const care = {
    id: "e1", profileId: "p", bikeId: "b", servicedOn: "2026-06-01", odometerKm: null, entryKind: "care", workshopName: null,
    costCents: 500, note: "geölt", origin: "self", voidedAt: null, createdAt: "2026-06-01T10:00:00Z",
    items: [{ id: "x", equipmentId: "c", task: "lubricate", resetsIntervalId: "i", removedTo: null, installedId: null }],
  };
  beforeEach(() => {
    equipment = [bike, chain];
    intervals = [lube];
    rides = [{ activityId: "1", date: "2026-02-01", km: 300, sport: "ride" }];
  });

  it("„Erledigt“ trägt ein, die Zusammenfassung bietet Rückgängig an", async () => {
    render(<EquipmentPage />);
    entries = [care];
    fireEvent.click(button("Erledigt: Kette, Schmieren"));
    expect(await screen.findByText("Eingetragen. Kette: Schmieren")).toBeTruthy();
    expect(saveService.mock.calls[0][0].items).toEqual([{ equipmentId: "c", task: "lubricate", resetsIntervalId: "i" }]);
    fireEvent.click(button("Rückgängig"));
    await waitFor(() => expect(undo).toHaveBeenCalledWith(RECEIPT));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("klappt das Eintragen nicht, steht der Grund da", async () => {
    saveService.mockResolvedValueOnce({ ok: false, error: { message: "RLS" } });
    render(<EquipmentPage />);
    fireEvent.click(button("Erledigt: Kette, Schmieren"));
    expect(await screen.findByText(/nicht geklappt: RLS/)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("Pflege: Arbeit wählen, Erinnerung abwählen, eintragen", async () => {
    render(<EquipmentPage />);
    fireEvent.click(button("Service eintragen"));
    fireEvent.click(button("Eintragen"));
    expect(screen.getByText("Wähl mindestens eine Arbeit aus.")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("km-Stand").value).toBe("300");
    fireEvent.click(within(screen.getByRole("group", { name: "Arbeiten an: Kette", hidden: true })).getByLabelText("Schmieren"));
    fireEvent.click(screen.getByLabelText("Kette: Schmieren alle 200 km"));
    fireEvent.click(button("Eintragen"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saveService.mock.calls[0][0].items).toEqual([{ equipmentId: "c", task: "lubricate", resetsIntervalId: null }]);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("fälliger Tausch öffnet die Maske gleich mit dem richtigen Teil", async () => {
    intervals = [{ ...lube, task: "replace" }];
    equipment = [bike, chain, item({ id: "l", kind: "part", partType: "chain", name: "Ersatzkette" })];
    render(<EquipmentPage />);
    expect(screen.getByText("Ersatzkette · gesamt 0 km")).toBeTruthy();
    fireEvent.click(button("Tauschen: Kette, Tauschen"));
    expect(screen.getByLabelText<HTMLSelectElement>("Welches Teil?").value).toBe("c");
    fireEvent.click(screen.getByLabelText("Aus dem Lager"));
    fireEvent.change(screen.getByLabelText("Welches aus dem Lager?"), { target: { value: "l" } });
    fireEvent.click(screen.getByLabelText("Ins Lager, für später"));
    fireEvent.click(button("Eintragen"));
    await waitFor(() => expect(saveService).toHaveBeenCalledTimes(1));
    expect(saveService.mock.calls[0][0].swaps).toEqual([{ oldId: "c", removedTo: "stock", installed: { existingId: "l" } }]);
  });

  it("Werkstatt: mehrere Tausche, einer lässt sich wieder rausnehmen", () => {
    render(<EquipmentPage />);
    fireEvent.click(button("Service eintragen"));
    fireEvent.click(screen.getByLabelText("Werkstatt"));
    fireEvent.click(button("Noch ein Teil"));
    expect(screen.getAllByLabelText("Welches Teil?")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Diesen Tausch rausnehmen" })[0]);
    expect(screen.getAllByLabelText("Welches Teil?")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Welches Teil?"), { target: { value: "c" } });
    fireEvent.click(screen.getByLabelText("Anderes Modell"));
    expect(screen.getByLabelText("Marke und Modell suchen")).toBeTruthy();
    expect(screen.getByText("Was wurde gemacht?")).toBeTruthy();
    fireEvent.click(button("Eintragen"));
    expect(screen.getByText("Bitte schreib dazu, welche Werkstatt es war.")).toBeTruthy();
  });

  it("Servicebuch: bearbeiten, stornieren mit Nachfrage, Stornierte einblenden", async () => {
    entries = [care, { ...care, id: "e0", voidedAt: "2026-06-02T00:00:00Z", note: "Quatsch" }];
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    render(<EquipmentPage />);
    fireEvent.click(button("Servicebuch"));
    expect(screen.queryByText("Quatsch")).toBeNull();
    fireEvent.click(screen.getByLabelText("Stornierte zeigen (1)"));
    expect(screen.getByText("Quatsch")).toBeTruthy();

    fireEvent.click(button(/^Stornieren/));
    expect(cancelEntry).not.toHaveBeenCalled();
    fireEvent.click(button(/^Stornieren/));
    await waitFor(() => expect(cancelEntry).toHaveBeenCalledWith("e1", []));
    expect(confirm).toHaveBeenCalledTimes(2);

    fireEvent.click(await screen.findByRole("button", { name: /^Bearbeiten/ }));
    fireEvent.change(screen.getByLabelText("Kosten in Euro (freiwillig)"), { target: { value: "12,50" } });
    fireEvent.click(button("Speichern"));
    await waitFor(() => expect(updateEntry).toHaveBeenCalledTimes(1));
    expect(updateEntry.mock.calls[0]).toEqual(["e1", expect.objectContaining({ costCents: 1250, servicedOn: "2026-06-01", note: "geölt" })]);
    expect(await screen.findByLabelText("Stornierte zeigen (1)")).toBeTruthy();
  });

  it("Tausch stornieren geht nicht mehr, wenn danach etwas anderes verbaut wurde", () => {
    entries = [{ ...care, entryKind: "swap", items: [{ ...care.items[0], task: "replace", equipmentId: "alt", removedTo: "stock", installedId: "neu" }] }];
    equipment = [bike, chain, item({ id: "alt", kind: "part", partType: "chain", name: "Alte Kette" })];
    render(<EquipmentPage />);
    fireEvent.click(button("Servicebuch"));
    fireEvent.click(button(/^Stornieren/));
    expect(screen.getByText(/inzwischen etwas anderes verbaut/)).toBeTruthy();
    expect(cancelEntry).not.toHaveBeenCalled();
  });
});
