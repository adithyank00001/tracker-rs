import type { Metadata } from "next";
import Link from "next/link";
import { SuccessWaitingRoom } from "@/components/success/SuccessWaitingRoom";
import { useOlderCta } from "@/lib/billing-mode";

export const metadata: Metadata = {
  title: "Payment Status | LeadRabbit AI",
  description: "Payment result for your LeadRabbit AI purchase.",
};

export default function SuccessPage({
  searchParams,
}: {
  searchParams: { status?: string };
}) {
  const rawStatus = searchParams.status;

  // NOTE:
  // Dodo does not document a fixed query param name/value for status,
  // and in practice we are often redirected here without any status.
  // To avoid confusing users, we treat landing on this page as a
  // successful return from checkout and keep the message optimistic.
  const isCanceled =
    rawStatus === "canceled" ||
    rawStatus === "cancelled" ||
    rawStatus === "failed";

  const title = isCanceled
    ? "Payment canceled"
    : "Payment successful 🎉";

  const description = isCanceled
    ? "Your payment was canceled. You haven’t been charged. You can try again anytime."
    : "Thanks for your purchase! Check your email to set your password and access LeadRabbit. Your Lifetime Access will be ready once you complete the invite.";

  const isSuccess = !isCanceled;
  const useOlderCtaMode = useOlderCta();

  return (
    <div className="container mx-auto px-4 py-16 md:py-24">
      <div className="mx-auto max-w-lg space-y-8 text-center">
        <div className="space-y-3">
          <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </div>

        <div className="flex flex-col gap-3 items-center justify-center">
          {isSuccess ? (
            <SuccessWaitingRoom />
          ) : (
            <>
              {useOlderCtaMode ? (
                <Link
                  href="/login?redirectTo=/onboarding/step-1"
                  className="inline-flex items-center justify-center rounded-md border border-input bg-background px-6 py-2.5 text-sm font-medium text-foreground shadow-sm hover:bg-accent hover:text-accent-foreground transition"
                >
                  Get Started
                </Link>
              ) : (
                <Link
                  href="/#pricing"
                  className="inline-flex items-center justify-center rounded-md border border-input bg-background px-6 py-2.5 text-sm font-medium text-foreground shadow-sm hover:bg-accent hover:text-accent-foreground transition"
                >
                  Back to Pricing
                </Link>
              )}
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:opacity-90"
              >
                Go to Dashboard
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

