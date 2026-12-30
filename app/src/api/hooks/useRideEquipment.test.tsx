/* Tests: api/hooks/useRideEquipment.ts — Zuordnung laden, setzen, zurücknehmen. */

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const set = vi.fn();
const clear = vi.fn();
vi.mock("../supabase/ride-equipment", () => ({
  getRideEquipment: load,
  setRideEquipment: set,
  clearRideEquipment: clear,
}));

const { createHarness, deferred } = await import("../../test/harness");
const { useOwnRideEquipment } = await import("./useRideEquipment");

beforeEach(() => {
  load.mockReset().mockResolvedValue({ ok: true, overrides: { i1: "b2" } });
  set.mockReset().mockResolvedValue({ ok: true });
  clear.mockReset().mockResolvedValue({ ok: true });
});

async function renderLoaded() {
  const { wrapper, queryClient } = createHarness({ userId: "p" });
  const view = renderHook(() => useOwnRideEquipment(), { wrapper });
  await waitFor(() => expect(view.result.current.overrides).toEqual({ i1: "b2" }));
  return { ...view, queryClient };
}

describe("useOwnRideEquipment", () => {
  it("setzt eine Zuordnung und zeigt sie sofort", async () => {
    const view = await renderLoaded();
    await act(async () => {
      expect(await view.result.current.assign("i2", "b3")).toEqual({ ok: true });
    });
    expect(set).toHaveBeenCalledWith("p", "i2", "b3");
    await waitFor(() => expect(view.result.current.overrides).toEqual({ i1: "b2", i2: "b3" }));
  });

  it("null nimmt die Zuordnung zurück", async () => {
    const view = await renderLoaded();
    await act(async () => {
      await view.result.current.assign("i1", null);
    });
    expect(clear).toHaveBeenCalledWith("p", "i1");
    await waitFor(() => expect(view.result.current.overrides).toEqual({}));
  });

  it("Fehler: Result statt Wurf, die alte Zuordnung bleibt", async () => {
    set.mockResolvedValue({ ok: false, error: { code: "UNKNOWN", message: "RLS" } });
    const view = await renderLoaded();
    await act(async () => {
      expect(await view.result.current.assign("i1", "b3")).toMatchObject({ ok: false, error: { message: "RLS" } });
    });
    expect(view.result.current.overrides).toEqual({ i1: "b2" });
  });

  it("ein älteres Nachladen, das später fertig wird, dreht die Zuordnung nicht zurück", async () => {
    const view = await renderLoaded();
    const slow = deferred<object>();
    load.mockReturnValue(slow.promise);
    void view.queryClient.refetchQueries({ queryKey: ["ride-equipment", "p"] });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => {
      await view.result.current.assign("i1", "b3");
      slow.resolve({ ok: true, overrides: { i1: "b2" } });
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(view.result.current.overrides).toEqual({ i1: "b3" });
  });

  it("ohne Session: leer, Schreiben meldet einen Fehler", async () => {
    const { wrapper } = createHarness({ userId: null });
    const view = renderHook(() => useOwnRideEquipment(), { wrapper });
    expect(view.result.current.overrides).toEqual({});
    expect(await view.result.current.assign("i1", "b3")).toMatchObject({ ok: false });
    expect(load).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
});
