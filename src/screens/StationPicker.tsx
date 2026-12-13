import { useMemo, useState } from "react";
import { DEMO_COACH, DEMO_CRS, DEMO_SERVICE_ID } from "../lib/demo";
import { unlockAudio } from "../lib/announce";
import { navigate } from "../lib/route";
import { quickPickStations, searchStations } from "../lib/stations";

export function StationPicker({ mock }: { mock: boolean | null }) {
  const [query, setQuery] = useState("");
  const quick = quickPickStations();
  const results = useMemo(() => searchStations(query), [query]);
  const typed = query.trim().toUpperCase();
  const offerCode = /^[A-Z]{3}$/u.test(typed) && !results.some((station) => station.crs === typed);

  function open(crs: string) {
    navigate(`/board?crs=${crs}`);
  }

  function startDemo() {
    unlockAudio();
    navigate(`/watch?crs=${DEMO_CRS}&service=${DEMO_SERVICE_ID}&coach=${DEMO_COACH}&demo=1`);
  }

  return (
    <div className="px-4 pt-6 pb-10">
      <p className="text-[11px] font-bold tracking-[0.22em] text-signal uppercase">UK rail</p>
      <h1 className="mt-1 font-serif text-5xl leading-none">Where are you boarding?</h1>
      <p className="mt-3 max-w-sm text-base text-muted">
        Pick a station, snipe the train, and get buzzed the moment the platform appears.
      </p>

      <label className="mt-6 block">
        <span className="sr-only">Search stations</span>
        <input
          data-testid="station-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Station or CRS, e.g. York or KGX"
          autoCapitalize="characters"
          autoCorrect="off"
          className="w-full rounded-2xl border border-line bg-panel px-4 py-3.5 text-base text-ink outline-none placeholder:text-muted"
        />
      </label>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {quick.map((station) => (
          <button
            key={station.crs}
            type="button"
            data-testid={`chip-${station.crs}`}
            onClick={() => open(station.crs)}
            className="shrink-0 rounded-full border border-line bg-panel px-3 py-2 text-left"
          >
            <span className="block text-[10px] font-bold tracking-wider text-signal">{station.crs}</span>
            <span className="block text-sm font-medium">{station.short}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        data-testid="test-alert"
        onClick={startDemo}
        className="mt-4 w-full rounded-2xl bg-signal px-4 py-3.5 text-left text-bg"
      >
        <span className="block text-base font-bold">Test alert / Demo</span>
        <span className="mt-0.5 block text-sm text-bg/80">
          {mock === false ? "Plays a fake TBC → hint → allocated → changed sequence." : "No API key needed. TBC, incoming stock, allocation, then a platform change."}
        </span>
      </button>

      <ul className="mt-5 divide-y divide-line" data-testid="station-results">
        {query.trim() ? null : (
          <li className="py-3 text-sm text-muted">Search for any station, or tap a chip.</li>
        )}
        {offerCode ? (
          <li>
            <button type="button" onClick={() => open(typed)} className="flex w-full items-center justify-between py-3 text-left">
              <span className="font-medium">Look up {typed}</span>
              <span className="text-sm text-muted">Any CRS</span>
            </button>
          </li>
        ) : null}
        {(query.trim() ? results : []).map((station) => (
          <li key={station.crs}>
            <button
              type="button"
              onClick={() => open(station.crs)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left"
            >
              <span className="font-medium">{station.name}</span>
              <span className="font-mono text-sm text-muted">{station.crs}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
