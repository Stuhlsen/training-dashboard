/* Tests: features/equipment/BikeView.tsx — jsdom hat kein WebGL, die 3D-Szene
   wird darum durch einen Platzhalter ersetzt. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentItemView } from "./equipment-types";

const webgl = { value: true };
const scene = { fails: false };

vi.mock("./scene/webgl", () => ({ hasWebGL: () => webgl.value }));
vi.mock("./scene/EquipmentScene", () => ({
  default: ({ onSelect }: { onSelect: (partType: string | null) => void }) => {
    if (scene.fails) throw new Error("Modell lädt nicht");
    return (
      <div>
        <p>3D-Szene</p>
        <button type="button" onClick={() => onSelect("saddle")}>Sattel antippen</button>
        <button type="button" onClick={() => onSelect("cassette")}>Kassette antippen</button>
      </div>
    );
  },
}));

const { BikeView } = await import("./BikeView");

const view = (partType: string, name: string, status: EquipmentItemView["status"]) =>
  ({ item: { id: partType, partType, name }, status }) as EquipmentItemView;
const parts = [view("chain", "Kette", "due"), view("saddle", "Sattel", "ok")];

const show = (over: Partial<Parameters<typeof BikeView>[0]> = {}) =>
  render(
    <BikeView parts={parts} bikeType="gravel" initialMode="3d" renderPart={(part) => <p>Detail: {part.item.name}</p>} {...over}>
      <p>Die Liste</p>
    </BikeView>,
  );

beforeEach(() => {
  webgl.value = true;
  scene.fails = false;
});
afterEach(cleanup);

describe("BikeView", () => {
  it("zeigt 3D und wechselt zur Liste und zurück", async () => {
    show();
    expect(await screen.findByText("3D-Szene")).toBeDefined();
    expect(screen.queryByText("Die Liste")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Liste" }));
    expect(screen.getByText("Die Liste")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(await screen.findByText("3D-Szene")).toBeDefined();
  });

  it("zeigt nach dem Antippen das Detail, bei fehlendem Teil einen Hinweis", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Sattel antippen" }));
    expect(screen.getByText("Detail: Sattel")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Kassette antippen" }));
    expect(screen.getByText(/Kassette ist an diesem Rad nicht angelegt/)).toBeDefined();
  });

  it("nennt Fälliges auch als Text zum Antippen", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Kette.*fällig/ }));
    expect(screen.getByText("Detail: Kette")).toBeDefined();
  });

  it("sagt bei anderen Radtypen, dass es ein Beispielmodell ist", async () => {
    show({ bikeType: "road" });
    expect(await screen.findByText(/Beispielmodell/)).toBeDefined();
  });

  it("bleibt ohne WebGL bei der Liste, ohne Umschalter", () => {
    webgl.value = false;
    show();
    expect(screen.getByText("Die Liste")).toBeDefined();
    expect(screen.queryByRole("button", { name: "3D" })).toBeNull();
  });

  it("fällt auf die Liste zurück, wenn die Szene scheitert", async () => {
    scene.fails = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    show();
    expect(await screen.findByText(/3D-Ansicht lädt gerade nicht/)).toBeDefined();
    expect(screen.getByText("Die Liste")).toBeDefined();
    quiet.mockRestore();
  });
});
