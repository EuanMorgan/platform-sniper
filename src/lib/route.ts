export type Route =
  | { screen: "pick" }
  | { screen: "board"; crs: string }
  | { screen: "watch"; crs: string; serviceId: string; coach: string; demo: boolean };

export function parseRoute(hash = window.location.hash): Route {
  const raw = hash.replace(/^#/u, "") || "/";
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  if (path === "/board") {
    return { screen: "board", crs: (params.get("crs") ?? "").toUpperCase() };
  }
  if (path === "/watch") {
    return {
      screen: "watch",
      crs: (params.get("crs") ?? "").toUpperCase(),
      serviceId: params.get("service") ?? "",
      coach: (params.get("coach") ?? "").toUpperCase(),
      demo: params.get("demo") === "1",
    };
  }
  return { screen: "pick" };
}

export function navigate(path: string): void {
  const next = path.startsWith("#") ? path : `#${path}`;
  if (window.location.hash === next) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = next;
  }
}
