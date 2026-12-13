import type { AlertKind, PlatformAlert } from "./types";

let audio: AudioContext | null = null;

export function unlockAudio(): void {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!audio) audio = new Ctx();
  if (audio.state === "suspended") void audio.resume();
}

function tone(context: AudioContext, frequency: number, when: number, duration: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.22, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(when);
  oscillator.stop(when + duration + 0.02);
}

export function chime(kind: AlertKind): void {
  try {
    unlockAudio();
    if (!audio) return;
    const now = audio.currentTime;
    if (kind === "incoming-hint") {
      tone(audio, 523, now, 0.18);
      return;
    }
    if (kind === "changed") {
      tone(audio, 494, now, 0.12);
      tone(audio, 659, now + 0.14, 0.12);
      tone(audio, 880, now + 0.28, 0.22);
      return;
    }
    tone(audio, 659, now, 0.14);
    tone(audio, 880, now + 0.16, 0.24);
  } catch {
    // Headless browsers and strict autoplay policies can refuse the chime.
  }
}

export function vibrate(kind: AlertKind): void {
  if (typeof navigator.vibrate !== "function") return;
  // Chrome logs an error if vibrate runs without a recent tap. Skip quietly.
  if (navigator.userActivation && !navigator.userActivation.isActive) return;
  if (kind === "incoming-hint") navigator.vibrate(80);
  else if (kind === "changed") navigator.vibrate([70, 40, 70, 40, 220]);
  else navigator.vibrate([140, 70, 180]);
}

export async function notify(alert: PlatformAlert): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const title = alert.platform ? `Platform ${alert.platform}` : "Platform update";
  const options = {
    body: alert.message,
    tag: "sniper-platform",
    renotify: true,
    icon: "/icons/icon-192.png",
  } as NotificationOptions;
  try {
    const registration = await navigator.serviceWorker?.ready;
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to the page Notification constructor.
  }
  new Notification(title, options);
}

export function announce(alert: PlatformAlert): void {
  chime(alert.kind);
  vibrate(alert.kind);
  void notify(alert);
  void fetch("/api/alerts/dispatch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: alert.platform ? `Platform ${alert.platform}` : "Platform Sniper",
      message: alert.message,
      url: window.location.href,
      priority: 1,
    }),
  }).catch(() => {
    // Remote channels are optional. The on-device alert already fired.
  });
}
