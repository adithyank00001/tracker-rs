"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

const POLL_INTERVAL_MS = 2000;
const MAX_ATTEMPTS = 15;

export function SuccessWaitingRoom() {
  const [active, setActive] = useState<boolean | null>(null);
  const [hitMaxAttempts, setHitMaxAttempts] = useState(false);
  const [notAuthenticated, setNotAuthenticated] = useState(false);
  const attemptsRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const clearPoll = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const poll = async () => {
      attemptsRef.current += 1;
      const count = attemptsRef.current;

      try {
        const res = await fetch("/api/billing/status", {
          credentials: "include",
        });
        if (res.status === 401) {
          clearPoll();
          setNotAuthenticated(true);
          return;
        }
        const data = (await res.json()) as { active?: boolean };
        if (data.active === true) {
          clearPoll();
          setActive(true);
          return;
        }
      } catch {
        // ignore network errors, will retry
      }

      if (count >= MAX_ATTEMPTS) {
        clearPoll();
        setHitMaxAttempts(true);
      }
    };

    poll();
    intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);

    return clearPoll;
  }, []);

  if (notAuthenticated) {
    return (
      <>
        <p className="text-muted-foreground max-w-md">
          If you paid as a guest, check your email for an invite link to set your password and log in. If you already have an account, log in below.
        </p>
        <Link
          href="/login?redirectTo=/success"
          className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90"
        >
          Log in
        </Link>
      </>
    );
  }

  if (active === true) {
    return (
      <>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90"
        >
          Go to Dashboard
        </Link>
        <p className="text-xs text-muted-foreground max-w-md">
          Your dashboard will automatically route you through onboarding if
          needed. Once setup is complete, your Lifetime Deal will give you full
          access.
        </p>
      </>
    );
  }

  if (hitMaxAttempts) {
    return (
      <>
        <p className="text-muted-foreground max-w-md">
          We have received your payment, but the system is taking a moment to
          sync. You can head to the dashboard now—your features will unlock
          shortly.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90"
        >
          Go to Dashboard
        </Link>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground">Confirming your payment…</p>
      </div>
    </>
  );
}
