"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { LeadFeed } from "@/components/dashboard/LeadFeed";
import { LeadDetail } from "@/components/dashboard/LeadDetail";
import { ResizableLeadLayout } from "@/components/dashboard/ResizableLeadLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MessageSquare, LogIn, ArrowUpCircle, Search, Loader2 } from "lucide-react";
import type { Post } from "@/types";
import type { User } from "@supabase/supabase-js";
import { getLeadInteractions } from "@/app/actions/leads";
import { PricingSection } from "@/components/landing/PricingSection";
import { PublicAuthProvider } from "@/components/PublicAuthProvider";
import { useLeadsAccess } from "@/components/dashboard/DashboardLayoutClient";
import { powerSearch, markPowerSearchAsUsed } from "@/app/actions/powerSearch";
import { toast } from "sonner";
import { DotLottieReact } from "@lottiefiles/dotlottie-react";

export default function DashboardPage() {
  const [leads, setLeads] = useState<Post[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [showPricing, setShowPricing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [hasUsedPowerSearch, setHasUsedPowerSearch] = useState(false);
  const [timeframe, setTimeframe] = useState<"week" | "month" | "year">("year");
  const [isPowerSearching, setIsPowerSearching] = useState(false);
  const [powerSearchCooldownUntil, setPowerSearchCooldownUntil] = useState<
    number | null
  >(null);
  const [showPowerSearchProgress, setShowPowerSearchProgress] = useState(false);
  const [powerSearchProgressPhase, setPowerSearchProgressPhase] = useState<
    "searching" | "analyzing"
  >("searching");
  const [powerSearchProgressValue, setPowerSearchProgressValue] = useState(0);
  const [powerSearchDoneCount, setPowerSearchDoneCount] = useState(0);
  const [powerSearchTotalCount, setPowerSearchTotalCount] = useState(0);
  const [powerSearchAlertIds, setPowerSearchAlertIds] = useState<string[] | null>(
    null
  );
  const powerSearchPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const powerSearchStartRef = useRef<number>(0);
  const powerSearchLastTotalRef = useRef<number>(0);
  const POWER_SEARCH_POLL_MS = 2500;
  const POWER_SEARCH_TIMEOUT_MS = 180000;
  const POWER_SEARCH_NO_LEADS_THRESHOLD_MS = 15000;
  const [showNoLeadsPopup, setShowNoLeadsPopup] = useState(false);
  const [noLeadsPopupShownOnce, setNoLeadsPopupShownOnce] = useState(false);

  const { canViewLeads, lockedReason } = useLeadsAccess();
  const searchParams = useSearchParams();

  // Create Supabase client once and reuse it
  const supabase = useMemo(() => createClient(), []);

  // Open pricing modal automatically when URL contains ?openPricing=1
  useEffect(() => {
    if (searchParams.get("openPricing") === "1") {
      setShowPricing(true);
    }
  }, [searchParams]);

  // Check real Supabase authentication
  useEffect(() => {
    async function checkUser() {
      try {
        const {
          data: { user: currentUser },
          error,
        } = await supabase.auth.getUser();
        if (error) {
          console.error("Error checking user:", error);
          setUser(null);
        } else {
          setUser(currentUser);
        }
      } catch (error) {
        console.error("Error checking user:", error);
        setUser(null);
      } finally {
        setUserLoading(false);
      }
    }

    checkUser();

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const newUser = session?.user ?? null;
      setUser(newUser);
      // Clear selected lead when user changes
      if (newUser?.id !== user?.id) {
        setSelectedLeadId(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, user?.id]);

  // Check if user has already used Instant Leads Search
  useEffect(() => {
    async function fetchPowerSearchStatus() {
      if (!user) {
        setHasUsedPowerSearch(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from("project_settings")
          .select("power_search_used_at")
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) {
          return;
        }

        setHasUsedPowerSearch(!!data?.power_search_used_at);
      } catch {
        // ignore
      }
    }

    if (!userLoading) {
      fetchPowerSearchStatus();
    }
  }, [supabase, user, userLoading]);

  // Poll for Power Search lead processing status when progress overlay is shown
  useEffect(() => {
    if (!showPowerSearchProgress || !powerSearchAlertIds?.length || !user) return;

    powerSearchStartRef.current = Date.now();

    const applyNoLeadsFlow = () => {
      if (powerSearchPollRef.current) {
        clearInterval(powerSearchPollRef.current);
        powerSearchPollRef.current = null;
      }
      setShowPowerSearchProgress(false);
      setPowerSearchAlertIds(null);
      setPowerSearchCooldownUntil(null);
      setShowNoLeadsPopup(true);
      if (!noLeadsPopupShownOnce) {
        setNoLeadsPopupShownOnce(true);
      } else {
        setHasUsedPowerSearch(true);
      }
    };

    const poll = async () => {
      const elapsed = Date.now() - powerSearchStartRef.current;
      if (elapsed > POWER_SEARCH_TIMEOUT_MS) {
        if (powerSearchPollRef.current) {
          clearInterval(powerSearchPollRef.current);
          powerSearchPollRef.current = null;
        }
        if (powerSearchLastTotalRef.current === 0) {
          applyNoLeadsFlow();
        } else {
          setPowerSearchProgressValue(100);
          setTimeout(async () => {
            await markPowerSearchAsUsed();
            setReloadToken((prev) => prev + 1);
            setHasUsedPowerSearch(true);
            setShowPowerSearchProgress(false);
            setPowerSearchAlertIds(null);
            toast.success("Instant Leads Search complete. Some leads may still be processing.");
          }, 500);
        }
        return;
      }

      const { data, error } = await supabase
        .from("leads")
        .select("id, processing_status")
        .eq("is_power_search", true)
        .in("alert_id", powerSearchAlertIds);

      if (error) return;

      const rows = data ?? [];
      const total = rows.length;
      powerSearchLastTotalRef.current = total;
      const processing = rows.filter(
        (r) =>
          r.processing_status === "new" || r.processing_status === "processing"
      ).length;
      const done = total - processing;

      if (total > 0) {
        setPowerSearchProgressPhase("analyzing");
        setPowerSearchTotalCount(total);
        setPowerSearchDoneCount(done);
        setPowerSearchProgressValue(total > 0 ? Math.round((done / total) * 100) : 0);

        if (processing === 0) {
          if (powerSearchPollRef.current) {
            clearInterval(powerSearchPollRef.current);
            powerSearchPollRef.current = null;
          }
          setPowerSearchProgressValue(100);
          setTimeout(async () => {
            await markPowerSearchAsUsed();
            setReloadToken((prev) => prev + 1);
            setHasUsedPowerSearch(true);
            setShowPowerSearchProgress(false);
            setPowerSearchAlertIds(null);
            toast.success("Leads ready! Your inbox has been updated.");
          }, 500);
        }
      } else if (elapsed > POWER_SEARCH_NO_LEADS_THRESHOLD_MS) {
        applyNoLeadsFlow();
      }
    };

    poll();
    powerSearchPollRef.current = setInterval(poll, POWER_SEARCH_POLL_MS);

    return () => {
      if (powerSearchPollRef.current) {
        clearInterval(powerSearchPollRef.current);
        powerSearchPollRef.current = null;
      }
    };
  }, [showPowerSearchProgress, powerSearchAlertIds, user, supabase, noLeadsPopupShownOnce]);

  // Initial data fetch - filter by user_id via alerts
  // Uses retry logic and keeps showing last good data on error (stale-while-revalidate)
  const MAX_RETRIES = 3;
  const RETRY_DELAY_MS = 1000;

  useEffect(() => {
    let cancelled = false;

    async function fetchLeads(retryCount = 0) {
      setError(null);

      if (!user) {
        setLeads([]);
        setLoading(false);
        return;
      }

       // When the user is not allowed to view leads (trial expired and no subscription),
       // do not fetch any leads from the database.
       if (!canViewLeads) {
         setLeads([]);
         setLoading(false);
         return;
       }

      try {
        // First, get ALL the user's active alert_id(s) (user can have multiple alerts)
        const { data: alertsData, error: alertsError } = await supabase
          .from("alerts")
          .select("id")
          .eq("user_id", user.id)
          .eq("is_active", true);

        if (alertsError) {
          console.warn("Alerts query failed, treating as no alerts", {
            message: (alertsError as any)?.message ?? "Unknown error",
            code: (alertsError as any)?.code,
          });
          const shouldRetry = retryCount < MAX_RETRIES;
          if (shouldRetry) {
            await new Promise((r) =>
              setTimeout(r, RETRY_DELAY_MS * (retryCount + 1)),
            );
            if (!cancelled) fetchLeads(retryCount + 1);
            return;
          }
          setError(
            "We couldn't load your leads right now. Please check your connection and try again.",
          );
          setLoading(false);
          return;
        }

        // If user has no alerts, they have no leads
        if (!alertsData || alertsData.length === 0) {
          setLeads([]);
          setLoading(false);
          return;
        }

        // Get all alert IDs
        const alertIds = alertsData.map((alert) => alert.id);

        // Fetch leads for ALL of this user's alerts (using .in() filter)
        // Exclude competitor posts and posts with opportunity_score < 40
        const { data, error } = await supabase
          .from("leads")
          .select("*")
          .eq("status", "new")
          .neq("poster_type", "competitor")
          .or("opportunity_score.gte.40,opportunity_score.is.null")
          .in("alert_id", alertIds)
          .order("created_utc", { ascending: false })
          .limit(50);

        if (cancelled) return;

        if (error) {
          console.error("Error fetching leads:", error);
          const shouldRetry = retryCount < MAX_RETRIES;
          if (shouldRetry) {
            await new Promise((r) =>
              setTimeout(r, RETRY_DELAY_MS * (retryCount + 1)),
            );
            if (!cancelled) fetchLeads(retryCount + 1);
            return;
          }
          setError(
            "Something went wrong while loading your leads. Please refresh or try again.",
          );
          setLoading(false);
          return;
        }

        const fetchedLeads = (data as Post[]) || [];

        // Fetch interactions for all leads
        const leadIds = fetchedLeads.map((lead) => lead.id);
        const interactionsResult = await getLeadInteractions(leadIds);

        // Merge interaction data into leads
        if (interactionsResult.success && interactionsResult.interactions) {
          const leadsWithInteractions = fetchedLeads.map((lead) => ({
            ...lead,
            is_seen: interactionsResult.interactions[lead.id]?.is_seen ?? false,
            is_saved:
              interactionsResult.interactions[lead.id]?.is_saved ?? false,
          }));
          setLeads(leadsWithInteractions);
        } else {
          // If interactions fetch fails, still show leads (graceful degradation)
          setLeads(fetchedLeads);
        }
      } catch (err) {
        console.error("Error fetching leads:", err);
        const shouldRetry = retryCount < MAX_RETRIES;
        if (shouldRetry) {
          await new Promise((r) =>
            setTimeout(r, RETRY_DELAY_MS * (retryCount + 1)),
          );
          if (!cancelled) fetchLeads(retryCount + 1);
          return;
        }
        setError(
          "We couldn’t reach the server. Please check your internet connection and try again.",
        );
      } finally {
        setLoading(false);
      }
    }

    if (!userLoading) {
      fetchLeads();
    }

    return () => {
      cancelled = true;
    };
  }, [supabase, user, userLoading, canViewLeads, reloadToken]);

  // Real-time subscription for new leads - filter by user's alerts
  useEffect(() => {
    if (!user || !canViewLeads) return;

    const currentUser = user;
    let channel: any = null;

    async function setupSubscription() {
      // Get ALL user's ACTIVE alert_ids (user can have multiple alerts)
      const { data: alertsData, error: alertsError } = await supabase
        .from("alerts")
        .select("id")
        .eq("user_id", currentUser.id)
        .eq("is_active", true);

      if (alertsError) {
        console.warn("Realtime alerts query failed, skipping subscription", {
          message: (alertsError as any)?.message ?? "Unknown error",
          code: (alertsError as any)?.code,
        });
        return;
      }

      if (!alertsData || alertsData.length === 0) return;

      // Subscribe to leads for ALL alerts; filter in callback
      const alertIds = alertsData.map((alert) => alert.id);

      channel = supabase
        .channel(`leads-channel-${currentUser.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "leads",
            filter: `status=eq.new`,
          },
          async (payload) => {
            const newLead = payload.new as Post;
            // Only add if: belongs to user's alert AND not a competitor AND (score >= 40 OR null/undefined)
            const isOwnAlert = alertIds.includes(newLead.alert_id);
            const isNotCompetitor = newLead.poster_type !== "competitor";
            const hasValidScore = newLead.opportunity_score == null || newLead.opportunity_score >= 40;
            
            if (isOwnAlert && isNotCompetitor && hasValidScore) {
              // Fetch interactions for the new lead
              const interactionsResult = await getLeadInteractions([
                newLead.id,
              ]);
              const leadWithInteractions = {
                ...newLead,
                is_seen:
                  interactionsResult.interactions[newLead.id]?.is_seen ?? false,
                is_saved:
                  interactionsResult.interactions[newLead.id]?.is_saved ??
                  false,
              };
              setLeads((prev) => [leadWithInteractions, ...prev]);
            }
          },
        )
        .subscribe();
    }

    setupSubscription();

    // Cleanup subscription on unmount
    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [supabase, user, canViewLeads]);

  // Handler to refresh interactions when status changes
  const handleStatusChange = async () => {
    if (!user || !canViewLeads || leads.length === 0) return;

    const leadIds = leads.map((lead) => lead.id);
    const interactionsResult = await getLeadInteractions(leadIds);

    if (interactionsResult.success && interactionsResult.interactions) {
      const leadsWithInteractions = leads.map((lead) => ({
        ...lead,
        is_seen: interactionsResult.interactions[lead.id]?.is_seen ?? false,
        is_saved: interactionsResult.interactions[lead.id]?.is_saved ?? false,
      }));
      setLeads(leadsWithInteractions);
    }
  };

  const activeLeadsCount = leads.length;

  const handleRetry = () => {
    setError(null);
    setLoading(true);
    setReloadToken((prev) => prev + 1);
  };

  const isPowerSearchDisabled =
    isPowerSearching ||
    (powerSearchCooldownUntil !== null &&
      Date.now() < powerSearchCooldownUntil) ||
    !canViewLeads ||
    !user ||
    hasUsedPowerSearch;

  const handlePowerSearchClick = async () => {
    if (!user || !canViewLeads || isPowerSearching) return;
    setIsPowerSearching(true);
    // Show progress overlay immediately so user sees feedback before data is imported
    setPowerSearchProgressPhase("searching");
    setPowerSearchProgressValue(0);
    setPowerSearchDoneCount(0);
    setPowerSearchTotalCount(0);
    setPowerSearchAlertIds(null);
    setShowPowerSearchProgress(true);
    try {
      const result = await powerSearch(timeframe);
      if (result.success) {
        setPowerSearchCooldownUntil(Date.now() + 60000);
        const { data: alertsData } = await supabase
          .from("alerts")
          .select("id")
          .eq("user_id", user!.id)
          .eq("is_active", true);
        const alertIds = (alertsData ?? []).map((a) => a.id);
        if (alertIds.length > 0) {
          setPowerSearchAlertIds(alertIds);
        } else {
          setShowPowerSearchProgress(false);
          setHasUsedPowerSearch(true);
          toast.success("Instant Leads Search started. New leads will appear when ready.");
        }
      } else if (result.error) {
        setShowPowerSearchProgress(false);
        toast.error(result.error);
      } else {
        setShowPowerSearchProgress(false);
        toast.error("Instant Leads Search failed. Please try again later.");
      }
    } catch {
      setShowPowerSearchProgress(false);
      toast.error("Instant Leads Search request failed. Please check your connection and try again.");
    } finally {
      setIsPowerSearching(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Upgrade popup reusing the existing subscription pricing section */}
      {showPricing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={() => setShowPricing(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-lg border bg-card p-6 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="[&>section#pricing]:mt-0 [&>section#pricing]:md:mt-0">
              <PublicAuthProvider>
                <PricingSection mode="subs" />
              </PublicAuthProvider>
            </div>
          </div>
        </div>
      )}

      {/* Power Search progress overlay */}
      {showPowerSearchProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 backdrop-blur-sm">
          <Card className="w-full max-w-md mx-4 border-2 shadow-xl">
            <CardContent className="pt-8 pb-8 px-8">
              <div className="flex flex-col items-center gap-6">
                <div className="w-[280px] h-[280px] flex items-center justify-center rounded-lg overflow-hidden [&_canvas]:!bg-transparent">
                  <DotLottieReact
                    src="https://lottie.host/2d3ba219-e0a3-45d1-ba9c-3bce40f984b0/sGyZk7QmBN.lottie"
                    loop
                    autoplay
                    backgroundColor="transparent"
                    style={{ width: 280, height: 280 }}
                  />
                </div>
                <div className="text-center space-y-1">
                  <h3 className="text-lg font-semibold">
                    {powerSearchProgressPhase === "searching"
                      ? "Searching Reddit"
                      : "Analyzing leads"}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {powerSearchProgressPhase === "searching"
                      ? "Finding posts that match your keywords…"
                      : "Processing your leads…"}
                  </p>
                </div>
                <div className="w-full max-w-xs">
                  <Progress
                    value={
                      powerSearchProgressPhase === "searching"
                        ? undefined
                        : powerSearchProgressValue
                    }
                    indeterminate={powerSearchProgressPhase === "searching"}
                    className="h-3"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* No leads found popup – user can close and try again (one more time) */}
      <AlertDialog open={showNoLeadsPopup} onOpenChange={setShowNoLeadsPopup}>
        <AlertDialogContent className="!bg-zinc-800 border-2 border-zinc-600 shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>No leads found</AlertDialogTitle>
            <AlertDialogDescription>
              No leads were found for your niche in the selected timeframe. Try checking your keywords and subreddits, or pick a different time range and run the search again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Close</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Header */}
      <div className="hidden border-b bg-secondary/30 px-4 py-3 md:block md:px-6 md:py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
              <MessageSquare className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold">Lead Inbox</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Discover new opportunities from Reddit posts
              </p>
            </div>
          </div>
          <div className="hidden text-right sm:block">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Active leads
            </p>
            <p className="text-sm font-semibold">
              {activeLeadsCount} {activeLeadsCount === 1 ? "lead" : "leads"}
            </p>
          </div>
        </div>
      </div>

      {/* Main content area takes the rest of the available height */}
      <div className="flex-1 min-h-0">
        {userLoading ? (
          <div className="h-full overflow-y-auto p-4">
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          </div>
        ) : !user ? (
          <div className="h-full flex items-center justify-center p-4">
            <Card className="max-w-md w-full">
              <CardContent className="pt-6">
                <div className="flex flex-col items-center justify-center text-center space-y-4">
                  <LogIn className="h-12 w-12 text-muted-foreground" />
                  <div>
                    <h3 className="text-lg font-semibold">No User Logged In</h3>
                    <p className="text-sm text-muted-foreground mt-2">
                      Please log in to view your leads
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : !canViewLeads ? (
          // Access ended: either free trial ended or subscription ended.
          <div className="h-full flex items-center justify-center p-4">
            <Card className="max-w-md w-full text-center border-orange-500/30 dark:border-orange-800">
              <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
                <div className="flex items-center justify-center h-12 w-12 rounded-full bg-orange-100 dark:bg-orange-950/50">
                  <ArrowUpCircle className="h-6 w-6 text-orange-600 dark:text-orange-400" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-semibold text-orange-600 dark:text-orange-400">
                    {lockedReason === "subscription"
                      ? "Your subscription has ended"
                      : "Your free trial has ended"}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {lockedReason === "subscription"
                      ? "Upgrade to start a new subscription and keep seeing new Reddit leads in your inbox."
                      : "Upgrade to a subscription plan to keep seeing new Reddit leads in your inbox."}
                  </p>
                </div>
                <Button
                  type="button"
                  className="mt-2 bg-orange-600 hover:bg-orange-700 text-white border-0"
                  onClick={() => setShowPricing(true)}
                >
                  Keep finding leads
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : error && activeLeadsCount === 0 ? (
          <div className="h-full flex items-center justify-center p-4">
            <Card className="max-w-md w-full">
              <CardContent className="pt-6 pb-6 space-y-4 text-center">
                <div className="flex flex-col items-center gap-2">
                  <p className="text-base font-semibold">Couldn’t load your leads</p>
                  <p className="text-sm text-muted-foreground">
                    {error}
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={handleRetry}>
                  Try again
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : activeLeadsCount === 0 ? (
          hasUsedPowerSearch ? (
            <div className="h-full overflow-y-auto p-4">
              <div className="space-y-4 max-w-5xl mx-auto w-full">
                {[...Array(6)].map((_, i) => (
                  <Skeleton key={i} className="h-32 w-full" />
                ))}
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center p-4">
              <div className="flex flex-col items-center gap-6 max-w-xl w-full">
                <p className="text-sm font-medium text-muted-foreground">
                  No leads found
                </p>
                <Card className="w-full text-center border-primary/30 dark:border-primary/50">
                  <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
                    <div className="flex items-center justify-center h-12 w-12 rounded-full bg-primary/10 dark:bg-primary/20">
                      <Search className="h-6 w-6 text-primary" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="text-lg font-semibold text-primary">
                        Run a one-time Instant Leads Search
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Use your current keywords and subreddits to backfill high-signal Reddit posts into your Lead Inbox.
                      </p>
                    </div>
                    <div className="flex flex-col items-center gap-3 w-full max-w-sm mt-2">
                      <div
                        className="inline-flex rounded-lg border border-input bg-muted/50 p-0.5"
                        role="group"
                        aria-label="Time range"
                      >
                        {(
                          [
                            { value: "week" as const, label: "Past Week" },
                            { value: "month" as const, label: "Past Month" },
                            { value: "year" as const, label: "Past Year" },
                          ] as const
                        ).map(({ value, label }, i) => (
                          <button
                            key={value}
                            type="button"
                            disabled={isPowerSearching || !user || !canViewLeads}
                            onClick={() => setTimeframe(value)}
                            className={`px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                              timeframe === value
                                ? `bg-primary text-primary-foreground shadow-sm ${
                                    i === 0 ? "rounded-l-md" : i === 2 ? "rounded-r-md" : "rounded-md"
                                  }`
                                : "bg-transparent text-muted-foreground hover:text-foreground hover:bg-muted first:rounded-l-md last:rounded-r-md"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <Button
                        type="button"
                        className="w-full bg-primary hover:bg-primary/90 text-primary-foreground border-0"
                        disabled={isPowerSearching || !user || !canViewLeads}
                        onClick={handlePowerSearchClick}
                      >
                        {isPowerSearching ? "Searching..." : "Run Instant Leads Search"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Stale-while-revalidate: show banner when refresh failed but we have data */}
            {error && activeLeadsCount > 0 && (
              <div className="shrink-0 border-b bg-amber-500/10 dark:bg-amber-900/20 px-4 py-2 flex items-center justify-between gap-4">
                <p className="text-sm text-amber-800 dark:text-amber-200">
                  Could not refresh. Showing last saved data.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                  Try again
                </Button>
              </div>
            )}
            {/* Mobile / tablet layout: existing stacked behavior, no resize */}
            <div className="h-full min-h-0 lg:hidden">
              <div
                className={`grid h-full min-h-0 gap-0 overflow-hidden ${
                  selectedLeadId ? "grid-cols-1" : "grid-cols-1"
                }`}
              >
                {/* Left Column: Lead Feed - hidden on mobile when detail is shown */}
                <div
                  className={
                    selectedLeadId
                      ? "hidden h-full min-h-0 overflow-y-auto scrollbar-hidden"
                      : "h-full min-h-0 overflow-y-auto scrollbar-hidden"
                  }
                >
                  {/* Mobile header (scrolls with the list) */}
                  <div className="border-b bg-secondary/30 px-4 py-3 md:hidden">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
                          <MessageSquare className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <h1 className="text-xl font-bold">Lead Inbox</h1>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Discover new opportunities from Reddit posts
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          Active leads
                        </p>
                        <p className="text-sm font-semibold">
                          {activeLeadsCount}{" "}
                          {activeLeadsCount === 1 ? "lead" : "leads"}
                        </p>
                      </div>
                    </div>
                  </div>
                  {loading ? (
                    <div className="p-4 space-y-4">
                      {[...Array(5)].map((_, i) => (
                        <div key={i} className="space-y-2">
                          <Skeleton className="h-32 w-full" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <LeadFeed
                      leads={leads}
                      selectedLeadId={selectedLeadId}
                      onLeadSelect={setSelectedLeadId}
                      onLeadDeleted={(leadId) => {
                        setLeads((prev) =>
                          prev.filter((lead) => lead.id !== leadId),
                        );
                        if (selectedLeadId === leadId) {
                          setSelectedLeadId(null);
                        }
                      }}
                      onStatusChange={handleStatusChange}
                    />
                  )}
                </div>

                {/* Right Column: Detail View - Only shown when a lead is selected */}
                {selectedLeadId && (
                  <div className="flex h-full min-h-0 flex-col overflow-y-auto scrollbar-hidden px-4 py-4">
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(null)}
                      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-3 py-2 -mt-1 touch-manipulation"
                      aria-label="Back to feed"
                    >
                      <span aria-hidden>←</span>
                      Back to feed
                    </button>
                    <LeadDetail
                      leadId={selectedLeadId}
                      onClose={() => setSelectedLeadId(null)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Desktop layout: resizable split between feed and detail */}
            <div className="hidden h-full min-h-0 lg:block">
              <ResizableLeadLayout
                leads={leads}
                loading={loading}
                selectedLeadId={selectedLeadId}
                onLeadSelect={setSelectedLeadId}
                onLeadDeleted={(leadId) => {
                  setLeads((prev) => prev.filter((lead) => lead.id !== leadId));
                  if (selectedLeadId === leadId) {
                    setSelectedLeadId(null);
                  }
                }}
                onCloseDetail={() => setSelectedLeadId(null)}
                onStatusChange={handleStatusChange}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
