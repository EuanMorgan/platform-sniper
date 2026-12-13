import { useEffect, useState } from "react";
import { fetchMeta, type MetaResponse } from "./lib/api";
import { parseRoute, type Route } from "./lib/route";
import { DepartureBoard } from "./screens/DepartureBoard";
import { StationPicker } from "./screens/StationPicker";
import { WatchScreen } from "./screens/WatchScreen";

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute());
  useEffect(() => {
    const onChange = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function App() {
  const route = useRoute();
  const [meta, setMeta] = useState<MetaResponse | null>(null);

  useEffect(() => {
    let stopped = false;
    fetchMeta()
      .then((next) => {
        if (!stopped) setMeta(next);
      })
      .catch(() => {
        if (!stopped) setMeta(null);
      });
    return () => {
      stopped = true;
    };
  }, []);

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      {meta?.mock ? (
        <p className="bg-amber px-4 py-2 text-center text-xs font-bold tracking-wide text-bg uppercase">
          Demo data · no RDM key on the server
        </p>
      ) : null}
      {meta && !meta.mock && !meta.staff ? (
        <p className="bg-panel px-4 py-2 text-center text-xs text-muted">
          Public board only · add a Staff Version key for earlier platforms
        </p>
      ) : null}
      {route.screen === "pick" ? <StationPicker mock={meta ? meta.mock : null} /> : null}
      {route.screen === "board" ? <DepartureBoard crs={route.crs} /> : null}
      {route.screen === "watch" ? (
        <WatchScreen crs={route.crs} serviceId={route.serviceId} coach={route.coach} autoDemo={route.demo} />
      ) : null}
    </div>
  );
}
