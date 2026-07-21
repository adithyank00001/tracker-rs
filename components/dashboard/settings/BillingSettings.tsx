"use client";

import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, CreditCard, Calendar, CheckCircle2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  cancelSubscription,
  getSubscriptionDetails,
} from "@/app/actions/billing";

export function BillingSettings() {
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [planType, setPlanType] = useState<string | null>(null);
  const [periodEndsAt, setPeriodEndsAt] = useState<string | null>(null);
  const [hasSubscription, setHasSubscription] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    loadSubscriptionDetails();
  }, []);

  async function loadSubscriptionDetails() {
    setLoading(true);
    const result = await getSubscriptionDetails();

    if (result.success) {
      setStatus(result.status);
      setPlanType(result.planType);
      setPeriodEndsAt(result.periodEndsAt);
      setHasSubscription(!!result.subscriptionId);
    } else {
      setMessage({ type: "error", text: result.error });
    }

    setLoading(false);
  }

  async function handleCancelSubscription() {
    setCancelling(true);
    setMessage(null);

    const result = await cancelSubscription();

    if (result.success) {
      setMessage({ type: "success", text: result.message });
      await loadSubscriptionDetails();
    } else {
      setMessage({ type: "error", text: result.error });
    }

    setCancelling(false);
    setShowCancelDialog(false);
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return "N/A";
    try {
      return new Date(dateString).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return dateString;
    }
  }

  function getPlanDisplayName(planType: string | null) {
    if (!planType) return "Unknown";
    const planMap: Record<string, string> = {
      subs_1: "Starter",
      subs_2: "Growth",
      subs_3: "Pro",
      subs: "Subscription",
      ltd: "Lifetime Deal",
      free: "Free Trial",
    };
    return planMap[planType] || planType;
  }

  function getStatusDisplayName(status: string | null) {
    if (!status) return "Unknown";
    const statusMap: Record<string, string> = {
      active: "Active",
      canceled_at_period_end: "Canceling at period end",
      past_due: "Past Due",
      canceled: "Canceled",
      unpaid: "Unpaid",
    };
    return statusMap[status] || status;
  }

  function getStatusColor(status: string | null) {
    if (!status) return "text-muted-foreground";
    const colorMap: Record<string, string> = {
      active: "text-green-600 dark:text-green-400",
      canceled_at_period_end: "text-orange-600 dark:text-orange-400",
      past_due: "text-red-600 dark:text-red-400",
      canceled: "text-muted-foreground",
      unpaid: "text-muted-foreground",
    };
    return colorMap[status] || "text-muted-foreground";
  }

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Billing & Subscription
          </CardTitle>
          <CardDescription>
            Manage your subscription and billing details
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-10 w-32" />
        </CardContent>
      </Card>
    );
  }

  // Show cancel button for any active plan in the UI.
  // The action itself will return a clear error message if there is no underlying subscription.
  const canCancel = status === "active";
  const isCanceling = status === "canceled_at_period_end";

  return (
    <>
      <Card id="billing-section">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Billing & Subscription
          </CardTitle>
          <CardDescription>
            Manage your subscription and billing details
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {message && (
            <Alert
              variant={message.type === "error" ? "destructive" : "default"}
            >
              {message.type === "success" ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              <AlertDescription>{message.text}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  Current Plan
                </p>
                <p className="text-lg font-semibold">
                  {getPlanDisplayName(planType)}
                </p>
              </div>
              <div className="space-y-1 text-right">
                <p className="text-sm font-medium text-muted-foreground">
                  Status
                </p>
                <p
                  className={`text-lg font-semibold ${getStatusColor(status)}`}
                >
                  {getStatusDisplayName(status)}
                </p>
              </div>
            </div>

            {periodEndsAt &&
              (status === "active" || status === "canceled_at_period_end") && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground border-t pt-4">
                  <Calendar className="h-4 w-4" />
                  <span>
                    {isCanceling ? "Access ends on" : "Next billing date"}:{" "}
                    <span className="font-medium text-foreground">
                      {formatDate(periodEndsAt)}
                    </span>
                  </span>
                </div>
              )}

            {status === "past_due" && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Your payment failed. Please update your payment method to
                  restore access.
                </AlertDescription>
              </Alert>
            )}

            {isCanceling && (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Your subscription is set to cancel at the end of your billing
                  period. You'll keep full access until{" "}
                  {formatDate(periodEndsAt)}.
                </AlertDescription>
              </Alert>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t pt-6">
            {canCancel && (
              <Button
                variant="outline"
                onClick={() => setShowCancelDialog(true)}
                disabled={cancelling}
                className="w-full sm:w-auto"
              >
                Cancel Subscription
              </Button>
            )}

            <p className="text-xs text-muted-foreground">
              Need help?{" "}
              <a
                href="/dashboard/talk-to-founder"
                className="underline hover:text-foreground"
              >
                Contact support
              </a>{" "}
              for refunds or billing questions.
            </p>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel Subscription?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>
                Your subscription will be cancelled at the end of your current
                billing period on{" "}
                <span className="font-semibold">
                  {formatDate(periodEndsAt)}
                </span>
                .
              </p>
              <p>
                You'll keep full access to all features until then. No refunds
                will be issued for the current period.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>
              Keep Subscription
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelSubscription}
              disabled={cancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelling ? "Cancelling..." : "Yes, Cancel Subscription"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
