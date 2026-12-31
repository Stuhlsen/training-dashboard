/* Tests: features/equipment/BikeView.tsx — jsdom hat kein WebGL, die 3D-Szene
   wird darum durch einen Platzhalter ersetzt. */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentItemView } from "./equipment-types";

const webgl = { value: true };
const scene = { fails: false };

vi.mock("./scene/webgl", () => ({ hasWebGL: () => webgl.value }));
vi.mock("./scene/EquipmentScene", () => ({
  default: ({ labels, onSelect }: { labels: Array<{ partType: string; text: string }>; onSelect: (partType: string | null) => void }) => {
    if (scene.fails) throw new Error("Modell lädt nicht");
    return (
      <div>
        <p>3D-Szene</p>
        {labels.map((label) => (
          <button key={label.partType} type="button" onClick={() => onSelect(label.partType)}>Schild {label.text}</button>
        ))}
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

  it("gibt jedem fälligen Teil ein Schild, das das Detail öffnet", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Schild Kette · fällig" }));
    expect(screen.getByText("Detail: Kette")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Schild Sattel/ })).toBeNull();
  });

  it("nennt Fälliges ohne Platz im Modell unter dem Rad", async () => {
    show({ parts: [view("custom", "Schloss", "due")] });
    fireEvent.click(await screen.findByRole("button", { name: /fällig/ }));
    expect(screen.getByText("Detail: Schloss")).toBeDefined();
  });

  it("lässt auch Verstecktes über die Auswahl ansteuern", async () => {
    show();
    await screen.findByText("3D-Szene");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "headset" } });
    expect(screen.getByText(/Steuersatz.*nicht angelegt/)).toBeDefined();
  });

  it("sagt bei Teilen ohne eigene Form, dass sie ein Beispiel ist", async () => {
    const own = { item: { id: "s", partType: "saddle", name: "Sattel", brand: "Demo", model: "Eins", catalogId: null }, status: "ok" } as EquipmentItemView;
    show({ parts: [own] });
    fireEvent.click(await screen.findByRole("button", { name: "Sattel antippen" }));
    expect(screen.getByText(/Form ist ein Beispiel/)).toBeDefined();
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
