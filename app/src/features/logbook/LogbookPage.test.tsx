/* Tests: Fahrtenbuch — Fahrt einem anderen Rad zuordnen (Fahrplan 35 E6). */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "../../test/harness";

const navigate = vi.fn();
const assign = vi.fn();
let canSee = true;
let equipment: object[] = [];
let overrides: Record<string, string> = {};
let isError = false;

const RIDE = { activityId: "i1", dateISO: "2026-06-01", dateShort: "01.06", name: "Feierabendrunde", km: 30, sport: "ride" };

vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("../../components/PageShell", () => ({ PageShell: ({ children }: { children: object }) => children }));
vi.mock("../../api/hooks/useActiveAthlete", () => ({ useActiveAthlete: () => ({ activeAthleteId: "athlete1" }) }));
vi.mock("../../api/hooks/useActiveSport", () => ({ useEffectiveSport: () => ({ effectiveSport: "ride" }) }));
vi.mock("../../api/hooks/useRides", () => ({
  useRides: () => ({ data: { rides: [RIDE], ridesAll: [RIDE] }, isLoading: false, error: null }),
}));
vi.mock("../../api/hooks/useBikefitMarkerDates", () => ({ useBikefitMarkerDates: () => ({ data: [] }) }));
vi.mock("../../hooks/useEquipmentAccess", () => ({ useEquipmentAccess: () => ({ canSee, isLoading: false }) }));
vi.mock("../../api/hooks/useEquipment", () => ({
  useOwnEquipment: () => ({ equipment, isLoading: false, isError: false }),
}));
vi.mock("../../api/hooks/useRideEquipment", () => ({
  useOwnRideEquipment: () => ({ overrides, isLoading: false, isError, assign }),
}));

const { LogbookPage } = await import("./LogbookPage");

const bike = (id: string, name: string, isDefault = false) => ({ id, name, kind: "bike", isDefault, installedAt: null, retiredAt: null });
const select = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Rad für Feierabendrunde am 01.06" });

beforeEach(() => {
  canSee = true;
  isError = false;
  equipment = [bike("g", "Gravel", true), bike("r", "Rennrad")];
  overrides = {};
  navigate.mockReset();
  assign.mockReset().mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("LogbookPage: Fahrt umhängen", () => {
  it("anderes Rad wählen schreibt die Zuordnung, ohne die Zeile zu öffnen", async () => {
    render(<LogbookPage />);
    expect(select().value).toBe("g");
    fireEvent.click(select());
    fireEvent.change(select(), { target: { value: "r" } });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("i1", "r"));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("zurück zum Standard löscht die Zuordnung", async () => {
    overrides = { i1: "r" };
    render(<LogbookPage />);
    fireEvent.change(select(), { target: { value: "g" } });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("i1", null));
  });

  it("zeigt die Wahl schon beim Speichern und nimmt solange keine zweite an", async () => {
    const answer = deferred<object>();
    assign.mockReturnValue(answer.promise);
    render(<LogbookPage />);
    fireEvent.change(select(), { target: { value: "r" } });
    expect(select().value).toBe("r");
    fireEvent.change(select(), { target: { value: "g" } });
    expect(assign).toHaveBeenCalledTimes(1);
    answer.resolve({ ok: true });
    await waitFor(() => expect(select().getAttribute("aria-busy")).toBe("false"));
  });

  it("Fehler beim Speichern: Meldung, das alte Rad steht wieder da", async () => {
    assign.mockResolvedValue({ ok: false, error: { code: "UNKNOWN", message: "RLS" } });
    render(<LogbookPage />);
    fireEvent.change(select(), { target: { value: "r" } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("RLS"));
    expect(select().value).toBe("g");
  });

  it("nur ein Rad: der Name steht da, ohne Auswahl", () => {
    equipment = [bike("g", "Gravel", true)];
    render(<LogbookPage />);
    expect(screen.getByText("Gravel")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("fremdes Fahrtenbuch, kein Rad angelegt oder Ladefehler: keine Spalte", () => {
    canSee = false;
    render(<LogbookPage />);
    expect(screen.queryByRole("columnheader", { name: "Rad" })).toBeNull();
    cleanup();

    canSee = true;
    equipment = [];
    render(<LogbookPage />);
    expect(screen.queryByRole("columnheader", { name: "Rad" })).toBeNull();
    cleanup();

    equipment = [bike("g", "Gravel", true)];
    isError = true;
    render(<LogbookPage />);
    expect(screen.queryByRole("columnheader", { name: "Rad" })).toBeNull();
    expect(screen.getByText(/Welche Fahrt zu welchem Rad gehört, lädt gerade nicht/)).toBeTruthy();
  });
});
