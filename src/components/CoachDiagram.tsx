import type { CoachPositionResult, CoachSlot } from "../lib/types";

function classLabel(slot: CoachSlot): string {
  if (slot.coachClass === "First") return "1st";
  if (slot.coachClass === "Standard") return "Std";
  if (slot.coachClass === "Mixed") return "Mix";
  return "";
}

export function CoachDiagram({ result }: { result: CoachPositionResult }) {
  const left = result.orientation === "terminus" ? "Front · far end" : result.orientation === "direction" ? "Front" : "";
  const right = result.orientation === "terminus" ? "Rear · buffers" : result.orientation === "direction" ? "Rear" : "";

  return (
    <section className="mt-5" data-testid="coach-diagram">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-bold tracking-wide uppercase text-muted">Your coach</h2>
        <span
          className={`text-[11px] font-bold tracking-wide uppercase ${result.formationSource === "live" ? "text-lime" : "text-amber"}`}
        >
          {result.headline}
        </span>
      </div>

      {result.selected ? (
        <div className="mt-2">
          <p className="font-serif text-4xl leading-none">Coach {result.selected.letter}</p>
          <p data-testid="coach-zone" className="mt-1 text-lg font-medium text-ink">
            {result.selected.zone}
          </p>
          {result.selected.detail ? <p className="mt-1 text-sm text-muted">{result.selected.detail}</p> : null}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">Pick a coach to see where it usually stops.</p>
      )}

      {result.coaches.length > 0 ? (
        <>
          <div className="mt-4 flex justify-between text-[10px] font-bold tracking-[0.14em] uppercase text-muted">
            <span>{left}</span>
            <span>{right}</span>
          </div>
          <div className="coach-scroll mt-2 flex gap-1 overflow-x-auto pb-1">
            {result.coaches.map((coach) => {
              const selected = result.selected?.letter === coach.letter;
              return (
                <div
                  key={coach.letter}
                  className={`flex min-w-14 flex-col items-center rounded-lg border px-1 py-2 ${
                    selected ? "border-lime bg-lime text-bg" : "border-line bg-panel-2 text-ink"
                  }`}
                >
                  <span className="font-serif text-2xl leading-none">{coach.letter}</span>
                  <span className={`mt-1 text-[10px] font-bold uppercase ${selected ? "text-bg/70" : "text-muted"}`}>
                    {classLabel(coach)}
                  </span>
                  {coach.quiet ? (
                    <span className={`text-[9px] font-bold uppercase ${selected ? "text-bg" : "text-lime"}`}>Quiet</span>
                  ) : null}
                  {coach.unreserved ? (
                    <span className={`text-[9px] font-bold uppercase ${selected ? "text-bg" : "text-ice"}`}>Open</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      <p className="mt-3 text-sm leading-relaxed text-muted">{result.note}</p>
    </section>
  );
}
