import { useState } from "react";
import { useActiveAthlete } from "../../api/hooks/useActiveAthlete";
import { useOwnEquipment } from "../../api/hooks/useEquipment";
import { useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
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
import { DANGER_BUTTON_STYLE, GHOST_ON_PAGE_STYLE, PRIMARY_BUTTON_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { bannerText, defaultQuestion, partSubtitle } from "./equipment-view-model";
import { ErrorList } from "./form-fields";
import { IndoorDeviceForm } from "./IndoorDeviceForm";
import { IntervalEditor } from "./IntervalEditor";
import { PartForm } from "./PartForm";
import { PartRow } from "./PartRow";
import { PlaceholderAdmin } from "./PlaceholderAdmin";

type Dialog =
  | { type: "bike"; bike: Equipment | null }
  | { type: "indoor"; device: Equipment | null }
  | { type: "part"; device: Equipment; part: Equipment | null }
  | { type: "plan"; itemId: string };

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
  const { devices, shoes, stock, equipment, rides, todayISO, dueCount, soonCount } = overview;
  const { remove } = useOwnEquipment();
  const { makeDefault } = useEquipmentSetup();
  const isAdmin = useIsAdmin();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = () => setDialog(null);

  if (overview.isLoading) return <Message>Lade Ausrüstung …</Message>;
  if (overview.isError) return <Message>Deine Ausrüstung lädt gerade nicht. Bitte versuch es gleich noch mal.</Message>;

  const run = async (write: () => Promise<Result>) => {
    setError(null);
    const result = await write();
    if (!result.ok) setError(`Das hat nicht geklappt: ${result.error.message}`);
  };
  const onRemove = (item: Equipment, text: string) => {
    if (window.confirm(`„${item.name}“ wirklich entfernen? ${text}`)) void run(() => remove(item.id));
  };
  const onMakeDefault = (item: Equipment) => {
    const isBike = item.kind === "bike";
    const current = equipment.find((other) => other.isDefault && (other.kind === "bike") === isBike);
    if (current && !window.confirm(defaultQuestion(item.name, isBike))) return;
    void run(() => makeDefault(current?.id ?? null, item.id));
  };

  const banner = bannerText(dueCount, soonCount);
  const planView =
    dialog?.type === "plan"
      ? [...devices.flatMap((device) => device.parts), ...shoes].find(({ item }) => item.id === dialog.itemId)
      : undefined;
  const openPlan = (itemId: string) => setDialog({ type: "plan", itemId });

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
      {banner && <Message>{banner}</Message>}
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
            onRemove={() =>
              onRemove(item, `Seine Teile kommen ins Lager.${isBike ? " Zugehörige Bike-Fittings bleiben erhalten." : ""}`)
            }
            onMakeDefault={() => onMakeDefault(item)}
            onAddPart={() => setDialog({ type: "part", device: item, part: null })}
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
          {stock.map((item) => (
            <div key={item.id} style={{ ...ROW_STYLE, justifyContent: "space-between", padding: "6px 0" }}>
              <span style={TEXT_STYLE}>{[item.name, partSubtitle(item)].filter(Boolean).join(" · ")}</span>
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
        <BikeWizard bike={dialog.bike} equipment={equipment} rides={rides} todayISO={todayISO} onClose={close} />
      )}
      {dialog?.type === "indoor" && (
        <IndoorDeviceForm device={dialog.device} equipment={equipment} todayISO={todayISO} onClose={close} />
      )}
      {dialog?.type === "part" && (
        <PartForm
          device={dialog.device}
          part={dialog.part}
          mountedTypes={equipment.flatMap((item) => (item.parentId === dialog.device.id && item.partType ? [item.partType] : []))}
          todayISO={todayISO}
          onClose={close}
        />
      )}
      {planView && <IntervalEditor view={planView} todayISO={todayISO} onClose={close} />}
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
