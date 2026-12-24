"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { linkImessage, saveNotificationSettings, unlinkImessage } from "@/app/account/notification-actions";
import { unwrap } from "@/lib/action-result";
import type { ImessageLink, NotificationSettings } from "@/lib/notify/settings";

const SEVERITY_LABELS = { info: "Everything, including gate changes", warning: "Delays, tight connections and worse", critical: "Only cancellations, diversions and missed connections" } as const;

/** Push keys arrive base64url-encoded; the browser wants raw bytes. */
export function urlBase64ToUint8Array(value: string) {
  const padded = `${value}${"=".repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

type PushState = "unsupported" | "needs-install" | "off" | "on" | "blocked" | "working";

function initialPushState(): PushState {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    // iOS only offers push to sites added to the Home Screen.
    const ios = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
    return ios ? "needs-install" : "unsupported";
  }
  return Notification.permission === "denied" ? "blocked" : "off";
}

export function AccountNotifications({ demo, imessage, initial, publicKey }: { demo: boolean; imessage?: ImessageLink; initial: NotificationSettings; publicKey: string | null }) {
  const [settings, setSettings] = useState(initial);
  const [pushState, setPushState] = useState<PushState>("off");
  const [error, setError] = useState("");

  useEffect(() => {
    // Read the browser's state after mount, so the server render and the first client render agree.
    let cancelled = false;
    (async () => {
      const state = initialPushState();
      if (state !== "off") return state;
      const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      return subscription ? "on" : "off";
    })()
      .catch((): PushState => "off")
      .then((state) => { if (!cancelled) setPushState(state); });
    return () => { cancelled = true; };
  }, []);

  async function save(next: NotificationSettings) {
    const previous = settings;
    setSettings(next);
    setError("");
    try {
      await unwrap(saveNotificationSettings(next));
    } catch (caught) {
      setSettings(previous);
      setError(caught instanceof Error ? caught.message : "Couldn’t save that.");
    }
  }

  async function enablePush() {
    if (!publicKey) return;
    setError("");
    setPushState("working");
    try {
      const registration = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setPushState(permission === "denied" ? "blocked" : "off"); return; }
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      const response = await fetch("/api/notifications/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Couldn’t turn on alerts.");
      setPushState("on");
    } catch (caught) {
      setPushState("off");
      setError(caught instanceof Error ? caught.message : "Couldn’t turn on alerts.");
    }
  }

  async function disablePush() {
    setPushState("working");
    const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (subscription) {
      await fetch("/api/notifications/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(() => undefined);
      await subscription.unsubscribe().catch(() => undefined);
    }
    setPushState("off");
  }

  return (
    <section className="account-panel account-notifications">
      <h2><BellRing aria-hidden="true" size={18} /> TripGuard alerts</h2>
      <p>When TripGuard spots a problem with a flight on one of your trips, it tells everyone on the trip.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <fieldset disabled={demo}>
        <label><input checked={settings.email} onChange={(event) => save({ ...settings, email: event.target.checked })} type="checkbox" /> Email me</label>
        <label><input checked={settings.push} onChange={(event) => save({ ...settings, push: event.target.checked })} type="checkbox" /> Send notifications to my devices</label>
        <label><input checked={settings.dailyBrief} onChange={(event) => save({ ...settings, dailyBrief: event.target.checked })} type="checkbox" /> Send me a morning brief on travel days</label>
        <label className="account-notifications-level">
          Tell me about
          <select onChange={(event) => save({ ...settings, minSeverity: event.target.value as NotificationSettings["minSeverity"] })} value={settings.minSeverity}>
            {Object.entries(SEVERITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </fieldset>
      {publicKey && settings.push && !demo ? (
        <div className="account-notifications-device">
          {pushState === "on" ? <><span>Notifications are on for this device.</span><button className="secondary-button" onClick={disablePush} type="button">Turn off here</button></>
            : pushState === "blocked" ? <span>Notifications are blocked for Tripboard in this browser’s settings.</span>
            : pushState === "needs-install" ? <span>On iPhone and iPad, add Tripboard to your Home Screen first (Share → Add to Home Screen), then open it from there to turn on notifications.</span>
            : pushState === "unsupported" ? <span>This browser can’t show notifications. You’ll still get email.</span>
            : <button className="primary-button" disabled={pushState === "working"} onClick={enablePush} type="button">{pushState === "working" ? "Turning on…" : "Turn on notifications on this device"}</button>}
        </div>
      ) : null}
      {imessage?.available && !demo ? <ImessageLinker initial={imessage} /> : null}
    </section>
  );
}

function ImessageLinker({ initial }: { initial: ImessageLink }) {
  const [link, setLink] = useState(initial);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await unwrap(linkImessage(phone));
      setLink({ available: true, handle: result.handle, assignedNumber: result.assignedNumber, status: result.status });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn’t start iMessage alerts.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    await unlinkImessage().catch(() => undefined);
    setLink({ ...link, handle: null, assignedNumber: null, status: "none" });
    setBusy(false);
  }

  return (
    <div className="account-imessage">
      <h3>iMessage</h3>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {link.status === "active" ? <p>TripGuard texts {link.handle} from {link.assignedNumber}. <button className="link-button" disabled={busy} onClick={stop} type="button">Turn off</button></p>
        : link.status === "pending" ? <p>Almost there: from {link.handle}, send any message to <strong>{link.assignedNumber}</strong> in iMessage. Alerts start once it arrives. <button className="link-button" disabled={busy} onClick={stop} type="button">Cancel</button></p>
        : <form onSubmit={start}>
          <label>Get alerts by iMessage <input autoComplete="tel" inputMode="tel" onChange={(event) => setPhone(event.target.value)} placeholder="+1 416 555 0100" type="tel" value={phone} /></label>
          <button className="secondary-button" disabled={busy || phone.trim().length < 8} type="submit">{busy ? "Starting…" : "Start"}</button>
        </form>}
    </div>
  );
}
