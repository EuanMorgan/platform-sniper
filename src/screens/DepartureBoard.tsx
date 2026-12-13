import { useEffect, useState } from "react";
import { ConfidenceBadge } from "../components/ConfidenceBadge";
import { fetchBoard, type BoardResponse } from "../lib/api";
import { coachChoices, resolveCoachPosition } from "../lib/coach-position";
import { navigate } from "../lib/route";
import { stationByCrs } from "../lib/stations";
import { departurePhrase } from "../lib/time";
import type { Departure } from "../lib/types";

export function DepartureBoard({ crs }: { crs: string }) {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Departure | null>(null);
  const [loading, setLoading] = useState(true);
  const known = stationByCrs(crs);

  useEffect(() => {
    document.title = `${crs} departures · Platform Sniper`;
  }, [crs]);

  useEffect(() => {
    let stopped = false;
    let timer = 0;

    async function load() {
      try {
        const next = await fetchBoard(crs);
        if (!stopped) {
          setBoard(next);
          setError(null);
        }
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : "Could not load departures");
      } finally {
        if (!stopped) {
          setLoading(false);
          timer = window.setTimeout(() => void load(), 20000);
        }
      }
    }

    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [crs]);

  return (
    <div className="px-4 pt-4 pb-28">
      <header className="flex items-center gap-3">
        <button type="button" onClick={() => navigate("/")} className="rounded-full border border-line px-3 py-2 text-sm">
          Back
        </button>
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.18em] text-signal uppercase">{crs}</p>
          <h1 className="font-serif text-[1.65rem] leading-tight">{board?.locationName ?? known?.name ?? crs}</h1>
        </div>
      </header>

      {error ? (
        <p className="mt-6 rounded-2xl border border-signal/40 bg-panel px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {board?.warnings.map((warning) => (
        <p key={warning} className="mt-3 text-sm text-amber">
          {warning}
        </p>
      ))}

      {loading && !board ? <p className="mt-8 text-muted">Loading departures…</p> : null}

      <ul className="mt-5 space-y-2" data-testid="departure-list">
        {board?.services.map((service) => (
          <li key={service.serviceId}>
            <button
              type="button"
              data-testid={`service-${service.serviceId}`}
              onClick={() => setPicked(service)}
              className={`w-full rounded-2xl border border-line bg-panel px-3 py-3 text-left ${service.cancelled ? "opacity-50" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-2xl leading-none">{service.scheduledDeparture || "--:--"}</p>
                  <p className="mt-1 text-xs text-muted">
                    {service.cancelled ? "Cancelled" : service.estimatedDeparture === "On time" ? departurePhrase(service.scheduledDeparture) : service.estimatedDeparture}
                  </p>
                </div>
                <PlatformPill service={service} />
              </div>
              <p className="mt-3 text-lg leading-tight font-medium">{service.destination}</p>
              <p className="mt-1 text-sm text-muted">
                {service.operator}
                {service.headcode ? ` · ${service.headcode}` : ""}
                {service.length ? ` · ${service.length} coaches` : ""}
              </p>
            </button>
          </li>
        ))}
      </ul>

      {board && board.services.length === 0 ? (
        <p className="mt-8 text-muted">No departures in this window.</p>
      ) : null}

      {picked ? <CoachSheet crs={crs} service={picked} onClose={() => setPicked(null)} /> : null}
    </div>
  );
}

function PlatformPill({ service }: { service: Departure }) {
  if (!service.platform) {
    return (
      <span className="rounded-xl border border-line px-3 py-2 text-center">
        <span className="block text-[10px] font-bold tracking-wider text-muted uppercase">Platform</span>
        <span className="font-serif text-3xl leading-none text-muted">TBC</span>
      </span>
    );
  }
  const tone =
    service.confidence === "confirmed"
      ? "bg-lime text-bg"
      : service.confidence === "advisory"
        ? "bg-amber text-bg"
        : "bg-ice text-bg";
  return (
    <span className={`rounded-xl px-3 py-2 text-center ${tone}`}>
      <span className="block text-[10px] font-bold tracking-wider uppercase opacity-70">Platform</span>
      <span className="font-serif text-3xl leading-none">{service.platform}</span>
    </span>
  );
}

function CoachSheet({ crs, service, onClose }: { crs: string; service: Departure; onClose: () => void }) {
  const preview = resolveCoachPosition({
    operator: service.operator,
    operatorCode: service.operatorCode,
    length: service.length,
    formation: service.formation,
    isReverseFormation: service.isReverseFormation,
    stationCrs: crs,
  });
  const letters = preview.coaches.length
    ? preview.coaches
    : coachChoices({
        operator: service.operator,
        operatorCode: service.operatorCode,
        length: service.length,
        formation: service.formation,
        isReverseFormation: service.isReverseFormation,
        stationCrs: crs,
      }).map((letter) => ({ letter, quiet: false, unreserved: false }));
  const [coach, setCoach] = useState<string | null>(null);
  const incoming = service.associations.find(
    (item) => item.category === "linked-from" || item.category === "join",
  );

  function watch() {
    if (!coach) return;
    const params = new URLSearchParams({ crs, service: service.serviceId, coach });
    if (service.rid) params.set("rid", service.rid);
    navigate(`/watch?${params.toString()}`);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/55" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Choose your coach"
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-bg px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <p className="text-sm text-muted">
          {service.scheduledDeparture} · {service.headcode ?? service.operator}
        </p>
        <h2 className="font-serif text-4xl leading-none">{service.destination}</h2>
        <div className="mt-3">
          <ConfidenceBadge confidence={service.confidence} />
        </div>
        {incoming ? (
          <p className="mt-3 text-sm text-ice">
            Incoming stock
            {incoming.headcode ? ` ${incoming.headcode}` : ""}
            {incoming.origin ? ` from ${incoming.origin}` : ""}
          </p>
        ) : null}
        <p className="mt-4 text-sm font-bold tracking-wide text-muted uppercase">Reserved coach</p>
        <div className="mt-2 grid grid-cols-6 gap-2" data-testid="coach-grid">
          {letters.map((item) => {
            const selected = coach === item.letter;
            return (
              <button
                key={item.letter}
                type="button"
                aria-pressed={selected}
                onClick={() => setCoach(item.letter)}
                className={`rounded-xl border py-3 text-center ${selected ? "border-lime bg-lime text-bg" : "border-line bg-panel"}`}
              >
                <span className="font-serif text-2xl leading-none">{item.letter}</span>
                {item.quiet ? <span className={`block text-[9px] font-bold uppercase ${selected ? "text-bg" : "text-lime"}`}>Quiet</span> : null}
                {item.unreserved ? <span className={`block text-[9px] font-bold uppercase ${selected ? "text-bg" : "text-ice"}`}>Open</span> : null}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-muted">{preview.headline === "Position unknown" ? preview.note : preview.headline}</p>
        <button
          type="button"
          data-testid="snipe"
          disabled={!coach || service.cancelled}
          onClick={watch}
          className="mt-4 w-full rounded-2xl bg-lime px-4 py-3.5 font-bold text-bg disabled:bg-panel disabled:text-muted"
        >
          {service.cancelled ? "Cancelled" : coach ? `Snipe coach ${coach}` : "Pick a coach"}
        </button>
      </div>
    </div>
  );
}
