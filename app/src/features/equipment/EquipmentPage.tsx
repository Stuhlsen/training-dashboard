import { useState } from "react";
import { useActiveAthlete } from "../../api/hooks/useActiveAthlete";
import { useOwnEquipment } from "../../api/hooks/useEquipment";
import { useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
import { useServiceBook, type ServiceReceipt } from "../../api/hooks/useServiceBook";
import { useIsAdmin } from "../../api/hooks/useSession";
import type { Equipment } from "../../api/supabase/equipment";
import type { Result } from "../../api/types";
import { GlassCard } from "../../components/GlassCard";
import { PageShell } from "../../components/PageShell";
import { useEquipmentAccess } from "../../hooks/useEquipmentAccess";
import { useEquipmentOverview } from "../../hooks/useEquipmentOverview";
import { HEADING_STYLE } from "../settings/section-styles";
import { BikeWizard } from "./BikeWizard";
import { DeviceCard } from "./DeviceCard";
import { DueList } from "./DueList";
import { DANGER_BUTTON_STYLE, GHOST_ON_PAGE_STYLE, PRIMARY_BUTTON_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { bannerText, defaultQuestion, formatKm, partSubtitle } from "./equipment-view-model";
import { ErrorList } from "./form-fields";
import { IndoorDeviceForm } from "./IndoorDeviceForm";
import { IntervalEditor } from "./IntervalEditor";
import { PartForm } from "./PartForm";
import { PartRow } from "./PartRow";
import { PlaceholderAdmin } from "./PlaceholderAdmin";
import { doneDraft, dueGroups, entryLines, servicesOf, type DueRow, type ServiceContext } from "./service-view-model";
import { ServiceBook } from "./ServiceBook";
import { ServiceLogDialog } from "./ServiceLogDialog";
import { UndoBar } from "./UndoBar";

type Dialog =
  | { type: "bike"; bike: Equipment | null }
  | { type: "indoor"; device: Equipment | null }
  | { type: "part"; device: Equipment; part: Equipment | null }
  | { type: "plan"; itemId: string }
  | { type: "service" | "book"; deviceId: string; swapPartId?: string };

const CARD_STYLE = { padding: "18px 20px" };

function Message({ children }: { children: string }) {
  return (
    <GlassCard style={CARD_STYLE}>
      <p style={TEXT_STYLE}>{children}</p>
    </GlassCard>
  );
}

function EquipmentContent({ athleteId }: { athleteId: string }) {
  const overview = useEquipmentOverview(athleteId);
  const { devices, shoes, stock, equipment, intervals, entries, rides, overrides, todayISO, dueCount, soonCount } = overview;
  const { remove } = useOwnEquipment();
  const { makeDefault } = useEquipmentSetup();
  const { save: saveService, undo } = useServiceBook();
  const isAdmin = useIsAdmin();
  const [dialog, setDialogState] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [receipt, setReceipt] = useState<ServiceReceipt | null>(null);
  const setDialog = (next: Dialog) => {
    // „Rückgängig" gilt nur, solange danach nichts anderes geändert wurde.
    setReceipt(null);
    setDialogState(next);
  };
  const close = () => setDialogState(null);

  const serviceView =
    dialog?.type === "service" || dialog?.type === "book" ? devices.find(({ item }) => item.id === dialog.deviceId) : undefined;

  if (overview.isLoading) return <Message>Lade Ausrüstung …</Message>;
  if (overview.isError) return <Message>Deine Ausrüstung lädt gerade nicht. Bitte versuch es gleich noch mal.</Message>;

  const run = async (write: () => Promise<Result>) => {
    setError(null);
    setReceipt(null);
    setIsBusy(true);
    const result = await write();
    setIsBusy(false);
    if (!result.ok) setError(`Das hat nicht geklappt: ${result.error.message}`);
  };
  const onDone = (row: DueRow) =>
    void run(async () => {
      const result = await saveService(doneDraft(row, intervals, todayISO));
      if (result.ok) setReceipt(result.receipt);
      return result;
    });
  const savedEntry = receipt && entries.find((entry) => entry.id === receipt.entryId);
  const onRemove = (item: Equipment, text: string) => {
    if (window.confirm(`„${item.name}“ wirklich entfernen? ${text}`)) void run(() => remove(item.id));
  };
  const removeDeviceText = (device: Equipment) =>
    [
      "Seine Teile kommen ins Lager, sein Servicebuch siehst du dann nicht mehr.",
      device.kind === "bike" && "Zugehörige Bike-Fittings bleiben erhalten.",
      Object.values(overrides).includes(device.id) && "Fahrten, die du ihm zugeordnet hast, zählen wieder zum Standard.",
    ]
      .filter(Boolean)
      .join(" ");
  const onMakeDefault = (item: Equipment) => {
    const isBike = item.kind === "bike";
    const current = equipment.find((other) => other.isDefault && (other.kind === "bike") === isBike);
    if (current && !window.confirm(defaultQuestion(item.name, isBike, Object.keys(overrides).length > 0))) return;
    void run(() => makeDefault(current?.id ?? null, item.id));
  };

  const banner = bannerText(dueCount, soonCount);
  const planView =
    dialog?.type === "plan"
      ? [...devices.flatMap((device) => device.parts), ...shoes].find(({ item }) => item.id === dialog.itemId)
      : undefined;
  const openPlan = (itemId: string) => setDialog({ type: "plan", itemId });
  const serviceContext: ServiceContext | null = serviceView
    ? {
        device: serviceView.item,
        parts: serviceView.parts.map(({ item }) => item),
        stock: stock.map(({ item }) => item),
        intervals,
        entries,
        todayISO,
      }
    : null;

  return (
    <div style={STACK_STYLE}>
      <div style={ROW_STYLE}>
        <button type="button" style={devices.length === 0 ? PRIMARY_BUTTON_STYLE : GHOST_ON_PAGE_STYLE} onClick={() => setDialog({ type: "bike", bike: null })}>
          Rad anlegen
        </button>
        <button type="button" style={GHOST_ON_PAGE_STYLE} onClick={() => setDialog({ type: "indoor", device: null })}>
          Rolle oder Smart-Bike anlegen
        </button>
      </div>
      <ErrorList errors={error ? [error] : []} />
      <DueList
        title={banner ?? "Gerade ist nichts fällig."}
        groups={dueGroups(devices, shoes)}
        withDevice={devices.length > 1}
        isBusy={isBusy}
        onDone={onDone}
        onSwap={({ deviceId, view }) => deviceId && setDialog({ type: "service", deviceId, swapPartId: view.item.id })}
      />
      {!rides && !overview.ridesLoading && (
        <Message>Deine Fahrten laden gerade nicht. Darum steht überall „—“ statt eines Stands.</Message>
      )}
      {devices.length === 0 && <Message>Noch kein Rad da. Leg eins an, dann sagen wir dir, wann welches Teil dran ist.</Message>}

      {devices.map((view) => {
        const { item } = view;
        const isBike = item.kind === "bike";
        return (
          <DeviceCard
            key={item.id}
            view={view}
            mountedBikeName={equipment.find(({ id }) => id === item.mountedBikeId)?.name ?? null}
            onEdit={() => setDialog(isBike ? { type: "bike", bike: item } : { type: "indoor", device: item })}
            onRemove={() => onRemove(item, removeDeviceText(item))}
            onMakeDefault={() => onMakeDefault(item)}
            onAddPart={() => setDialog({ type: "part", device: item, part: null })}
            onService={() => setDialog({ type: "service", deviceId: item.id })}
            onOpenBook={
              servicesOf(item.id, entries, true).length > 0 ? () => setDialog({ type: "book", deviceId: item.id }) : undefined
            }
            onEditPart={(part) => setDialog({ type: "part", device: item, part })}
            onEditPlan={(part) => openPlan(part.item.id)}
          />
        );
      })}

      {shoes.length > 0 && (
        <GlassCard style={CARD_STYLE}>
          <h2 style={{ ...HEADING_STYLE, marginTop: 0 }}>Schuhe</h2>
          <div style={STACK_STYLE}>
            {shoes.map((shoe) => (
              <PartRow key={shoe.item.id} view={shoe} onEditPlan={() => openPlan(shoe.item.id)} />
            ))}
          </div>
        </GlassCard>
      )}
      {stock.length > 0 && (
        <GlassCard style={CARD_STYLE}>
          <h2 style={{ ...HEADING_STYLE, marginTop: 0 }}>Im Lager</h2>
          {stock.map(({ item, totalKm }) => (
            <div key={item.id} style={{ ...ROW_STYLE, justifyContent: "space-between", padding: "6px 0" }}>
              <span style={TEXT_STYLE}>{[item.name, partSubtitle(item), `gesamt ${formatKm(totalKm)}`].filter(Boolean).join(" · ")}</span>
              <button
                type="button"
                style={DANGER_BUTTON_STYLE}
                aria-label={`Entfernen: ${item.name}`}
                onClick={() => onRemove(item, "Wartungsplan und Stand sind dann weg.")}
              >
                Entfernen
              </button>
            </div>
          ))}
        </GlassCard>
      )}
      {isAdmin && <PlaceholderAdmin />}

      {dialog?.type === "bike" && (
        <BikeWizard bike={dialog.bike} equipment={equipment} rides={rides} overrides={overrides} todayISO={todayISO} onClose={close} />
      )}
      {dialog?.type === "indoor" && (
        <IndoorDeviceForm device={dialog.device} equipment={equipment} todayISO={todayISO} onClose={close} />
      )}
      {dialog?.type === "part" && (
        <PartForm
          device={dialog.device}
          part={dialog.part}
          mountedTypes={equipment.flatMap((item) => (item.parentId === dialog.device.id && item.partType ? [item.partType] : []))}
          isBooked={entries.some((entry) => !entry.voidedAt && entry.items.some((i) => i.installedId && i.installedId === dialog.part?.id))}
          todayISO={todayISO}
          onClose={close}
        />
      )}
      {dialog?.type === "service" && serviceContext && (
        <ServiceLogDialog
          context={serviceContext}
          equipment={equipment}
          rides={rides}
          overrides={overrides}
          swapPartId={dialog.swapPartId}
          onSaved={setReceipt}
          onClose={close}
        />
      )}
      {dialog?.type === "book" && serviceContext && (
        <ServiceBook context={serviceContext} equipment={equipment} rides={rides} overrides={overrides} onClose={close} />
      )}
      {planView && <IntervalEditor view={planView} todayISO={todayISO} onClose={close} />}
      {receipt && (
        <UndoBar
          text={savedEntry ? `Eingetragen. ${entryLines(savedEntry, equipment, intervals).join(" · ")}` : "Eingetragen."}
          isBusy={isBusy}
          onUndo={() => void run(() => undo(receipt))}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
}

/** Ausrüstungs-Tab (Fahrplan 35 E4): was ist verbaut, was ist fällig. */
export function EquipmentPage() {
  const { activeAthleteId } = useActiveAthlete();
  const { canSee, isLoading } = useEquipmentAccess(activeAthleteId);
  return (
    <PageShell>
      <h1 style={{ fontFamily: "var(--font-disp)", margin: "0 0 20px", color: "var(--ink)" }}>Ausrüstung</h1>
      {canSee && <EquipmentContent key={activeAthleteId} athleteId={activeAthleteId} />}
      {!canSee && isLoading && <Message>Lade …</Message>}
      {!canSee && !isLoading && <Message>Ausrüstung siehst du nur in deiner eigenen Ansicht.</Message>}
    </PageShell>
  );
}
