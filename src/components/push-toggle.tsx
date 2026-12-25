"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client-api";
import { publicEnv } from "@/lib/env.public";

function applicationServerKey(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function PushToggle() {
  const vapidKey = publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported()) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setSubscribed(Boolean(subscription)))
      .catch(() => {});
  }, []);

  async function subscribeDevice(registration: ServiceWorkerRegistration) {
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey(vapidKey!),
    });
    await api("/api/push/subscribe", { method: "POST", json: subscription.toJSON() });
  }

  // Permission is requested only from this explicit click.
  async function enable() {
    if (!supported()) {
      toast.error("This browser cannot show reminders. On iPhone, add Sutra to your home screen.");
      return;
    }
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        toast.error("Notifications are blocked. Allow them in your browser settings.");
        return;
      }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      try {
        await subscribeDevice(registration);
      } catch {
        // The endpoint may belong to another account: take a fresh one.
        await (await registration.pushManager.getSubscription())?.unsubscribe();
        await subscribeDevice(registration);
      }
      setSubscribed(true);
      toast.success("Reminders are on for this device.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api("/api/push/subscribe", {
          method: "DELETE",
          json: { endpoint: subscription.endpoint },
        });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!vapidKey) {
    return <p className="text-sm">Reminders are not set up on this server yet.</p>;
  }
  return subscribed ? (
    <Button variant="outline" onClick={disable} disabled={busy}>
      <BellOff aria-hidden />
      Turn off reminders on this device
    </Button>
  ) : (
    <Button onClick={enable} disabled={busy}>
      <Bell aria-hidden />
      Turn on reminders
    </Button>
  );
}
