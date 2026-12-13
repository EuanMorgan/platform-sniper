import { useEffect, useRef, useState } from "react";
import { AlertFlash } from "../components/AlertFlash";
import { CoachDiagram } from "../components/CoachDiagram";
import { ConfidenceBadge } from "../components/ConfidenceBadge";
import { fetchMeta, fetchWatch, type WatchResponse } from "../lib/api";
import { announce, unlockAudio } from "../lib/announce";
import { base64UrlToBytes } from "../lib/base64url";
import { DEMO_STEPS } from "../lib/demo";
import { detectPlatformTransition } from "../lib/platform-state";
import { navigate } from "../lib/route";
import { departurePhrase } from "../lib/time";
import type { PlatformAlert, PlatformSnapshot } from "../lib/types";

const POLL_MS = 5000;

export function WatchScreen({
  crs,
  serviceId,
  coach,
  autoDemo,
}: {
  crs: string;
  serviceId: string;
  coach: string;
  autoDemo: boolean;
}) {
  const [watch, setWatch] = useState<WatchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<PlatformAlert | null>(null);
  const [flash, setFlash] = useState<{ id: number; alert: PlatformAlert } | null>(null);
  const [demo, setDemo] = useState<{ index: number; snapshot: PlatformSnapshot; title: string; detail: string } | null>(null);
  const [alertsOn, setAlertsOn] = useState(
    typeof Notification !== "undefined" && Notification.permission === "granted",
  );
  const previous = useRef<PlatformSnapshot | null>(null);
  const rid = useRef<string | undefined>(undefined);
  const demoToken = useRef(0);
  const demoActive = useRef(false);
  const flashId = useRef(0);

  function raise(alert: PlatformAlert) {
    flashId.current += 1;
    setFlash({ id: flashId.current, alert });
    setBanner(alert);
    announce(alert);
  }

  function beginDemo() {
    const token = demoToken.current + 1;
    demoToken.current = token;
    demoActive.current = true;
    unlockAudio();
    void (async () => {
      try {
        for (let index = 0; index < DEMO_STEPS.length; index += 1) {
          if (demoToken.current !== token) return;
          const step = DEMO_STEPS[index];
          if (!step) return;
          setDemo({ index, snapshot: step.snapshot, title: step.title, detail: step.detail });
          if (index > 0) {
            const prior = DEMO_STEPS[index - 1];
            if (!prior) return;
            const alert = detectPlatformTransition(prior.snapshot, step.snapshot);
            if (alert) raise(alert);
          }
          const hold = index === DEMO_STEPS.length - 1 ? 8000 : 1600;
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, hold);
          });
        }
        if (demoToken.current === token) setDemo(null);
      } finally {
        if (demoToken.current === token) demoActive.current = false;
      }
    })();
  }

  useEffect(() => {
    if (!autoDemo) return;
    beginDemo();
    return () => {
      demoToken.current += 1;
      demoActive.current = false;
    };
  }, [autoDemo]);

  useEffect(() => {
    document.title = "Watching · Platform Sniper";
    let stopped = false;
    let timer = 0;
    previous.current = null;

    async function tick() {
      try {
        const next = await fetchWatch({
          crs,
          serviceId,
          coach,
          rid: rid.current,
          previous: previous.current,
        });
        if (stopped) return;
        setWatch(next);
        if (next.service.rid) rid.current = next.service.rid;
        setError(null);
        if (next.alert && !demoActive.current) raise(next.alert);
        previous.current = next.snapshot;
        if (next.service.destination) {
          const platform = next.snapshot.platform ?? "TBC";
          document.title = `Platform ${platform} · ${next.service.destination}`;
        }
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : "Watch failed");
      } finally {
        if (!stopped) timer = window.setTimeout(() => void tick(), POLL_MS);
      }
    }

    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [crs, serviceId, coach]);

  const service = watch?.service;
  const snapshot = demo?.snapshot ?? watch?.snapshot ?? null;
  const calls = service?.subsequentCalls.slice(0, 3) ?? [];

  async function enableAlerts() {
    unlockAudio();
    if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      setAlertsOn(permission === "granted");
    } else {
      setAlertsOn(true);
    }
    try {
      const meta = await fetchMeta();
      if (!meta.vapidPublicKey || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
      const registration = await navigator.serviceWorker.ready;
      const keyBytes = base64UrlToBytes(meta.vapidPublicKey);
      const applicationServerKey = new ArrayBuffer(keyBytes.byteLength);
      new Uint8Array(applicationServerKey).set(keyBytes);
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subscription),
      });
    } catch {
      // Web Push is optional. Sound, vibration and page notifications still work.
    }
  }

  return (
    <div className="px-4 pt-4 pb-36">
      <header className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => navigate(crs ? `/board?crs=${crs}` : "/")} className="rounded-full border border-line px-3 py-2 text-sm">
          Board
        </button>
        <p className="text-[11px] font-bold tracking-[0.18em] text-muted uppercase">
          {demo ? `Demo ${demo.index + 1}/${DEMO_STEPS.length}` : `Polling ${POLL_MS / 1000}s`}
        </p>
      </header>

      {error ? (
        <p className="mt-4 rounded-2xl border border-signal/40 bg-panel px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-5">
        <p className="text-sm text-muted">
          {service ? `${service.scheduledDeparture} · ${service.cancelled ? "Cancelled" : service.estimatedDeparture === "On time" ? departurePhrase(service.scheduledDeparture) : service.estimatedDeparture}` : "Loading service…"}
        </p>
        <h1 className="font-serif text-5xl leading-none">{service?.destination ?? "Watching"}</h1>
        <p className="mt-2 text-sm text-muted">
          {service?.operator ?? crs}
          {service?.headcode ? ` · ${service.headcode}` : ""}
          {coach ? ` · Coach ${coach}` : ""}
        </p>
      </div>

      <div className="mt-5 rounded-3xl border border-line bg-panel px-4 py-4">
        <p className="text-[11px] font-bold tracking-[0.2em] text-muted uppercase">Platform</p>
        <p data-testid="watch-platform" className="font-serif text-[6.25rem] leading-none">
          {snapshot?.platform ?? (watch ? "TBC" : "…")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {snapshot ? <ConfidenceBadge confidence={snapshot.confidence} /> : null}
          {service?.isReverseFormation ? (
            <span className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase text-muted">
              Reverse formation
            </span>
          ) : null}
        </div>
        {demo ? <p className="mt-3 text-sm text-ice">{demo.detail}</p> : null}
        {!demo && service && service.associations.length > 0 ? (
          <p className="mt-3 text-sm text-ice">
            {service.associations
              .filter((item) => item.category === "linked-from" || item.category === "join")
              .map((item) => `Incoming stock ${item.headcode ?? ""} from ${item.origin ?? "another service"}`.trim())
              .join(" · ")}
          </p>
        ) : null}
      </div>

      {banner ? (
        <div role="status" data-testid="alert-banner" className="mt-3 rounded-2xl bg-lime px-4 py-3 text-bg">
          <p className="text-sm font-bold">{banner.message}</p>
          <button type="button" onClick={() => setBanner(null)} className="mt-1 text-xs font-bold uppercase tracking-wide">
            Dismiss
          </button>
        </div>
      ) : null}

      {watch ? <CoachDiagram result={watch.coach} /> : <p className="mt-6 text-muted">Placing the coach…</p>}

      {calls.length > 0 ? (
        <p className="mt-4 text-sm text-muted">
          Calling at {calls.map((call) => `${call.name}${call.time ? ` ${call.time}` : ""}`).join(" · ")}
        </p>
      ) : null}

      <p className="mt-4 text-xs leading-relaxed text-muted">
        On iPhone, add this to the Home Screen (iOS 16.4 or later) for alerts after the screen locks. This page polls while it is open.
      </p>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-lg gap-2">
          <button
            type="button"
            onClick={() => void enableAlerts()}
            className="rounded-2xl border border-line px-3 py-3 text-sm"
          >
            {alertsOn ? "Alerts on" : "Enable alerts"}
          </button>
          <button
            type="button"
            data-testid="replay-demo"
            onClick={beginDemo}
            className="flex-1 rounded-2xl bg-signal px-3 py-3 font-bold text-bg"
          >
            Test alert
          </button>
        </div>
      </div>

      {flash ? (
        <AlertFlash
          key={flash.id}
          alert={flash.alert}
          onDone={() => setFlash((current) => (current?.id === flash.id ? null : current))}
        />
      ) : null}
    </div>
  );
}
