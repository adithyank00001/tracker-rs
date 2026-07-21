"use client";

import { useEffect, useState, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { LeadFeed } from "@/components/dashboard/LeadFeed";
import { LeadDetail } from "@/components/dashboard/LeadDetail";
import { ResizableLeadLayout } from "@/components/dashboard/ResizableLeadLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Building2, LogIn, ArrowUpCircle } from "lucide-react";
import type { Post } from "@/types";
import type { User } from "@supabase/supabase-js";
import { getLeadInteractions } from "@/app/actions/leads";
import { useLeadsAccess } from "@/components/dashboard/DashboardLayoutClient";

export default function CompetitorMentionsPage() {
  const [leads, setLeads] = useState<Post[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [showPricing, setShowPricing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const { canViewLeads, lockedReason } = useLeadsAccess();

  const supabase = useMemo(() => createClient(), []);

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

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const newUser = session?.user ?? null;
      setUser(newUser);
      if (newUser?.id !== user?.id) {
        setSelectedLeadId(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, user?.id]);

  useEffect(() => {
    async function fetchLeads() {
      setError(null);

      if (!user) {
        setLeads([]);
        setLoading(false);
        return;
      }

      // If the user is not allowed to view leads (trial or subscription ended),
      // do not fetch any competitor mentions.
      if (!canViewLeads) {
        setLeads([]);
        setLoading(false);
        return;
      }

      try {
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
          setError(
            "We couldn’t load your competitor mentions right now. Please check your connection and try again.",
          );
          setLeads([]);
          setLoading(false);
          return;
        }

        if (!alertsData || alertsData.length === 0) {
          setLeads([]);
          setLoading(false);
          return;
        }

        const alertIds = alertsData.map((alert) => alert.id);

        const { data, error } = await supabase
          .from("leads")
          .select("*")
          .eq("poster_type", "competitor")
          .in("alert_id", alertIds)
          .order("created_utc", { ascending: false })
          .limit(50);

        if (error) {
          console.error("Error fetching competitor leads:", error);
          setError(
            "Something went wrong while loading competitor mentions. Please refresh or try again.",
          );
          setLeads([]);
          return;
        }

        const fetchedLeads = (data as Post[]) || [];

        const leadIds = fetchedLeads.map((lead) => lead.id);
        const interactionsResult = await getLeadInteractions(leadIds);

        if (interactionsResult.success && interactionsResult.interactions) {
          const leadsWithInteractions = fetchedLeads.map((lead) => ({
            ...lead,
            is_seen: interactionsResult.interactions[lead.id]?.is_seen ?? false,
            is_saved:
              interactionsResult.interactions[lead.id]?.is_saved ?? false,
          }));
          setLeads(leadsWithInteractions);
        } else {
          setLeads(fetchedLeads);
        }
      } catch (error) {
        console.error("Error fetching competitor leads:", error);
        setError(
          "We couldn’t reach the server. Please check your internet connection and try again.",
        );
        setLeads([]);
      } finally {
        setLoading(false);
      }
    }

    if (!userLoading) {
      fetchLeads();
    }
  }, [supabase, user, userLoading, canViewLeads, reloadToken]);

  const handleStatusChange = async () => {
    if (!user || leads.length === 0) return;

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

  const competitorPostsCount = leads.length;

  const handleRetry = () => {
    setError(null);
    setLoading(true);
    setReloadToken((prev) => prev + 1);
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
            {/* Reuse the public PricingSection via /dashboard page modal.
                Here we just send them there via query param. */}
          </div>
        </div>
      )}

      <div className="hidden border-b bg-secondary/30 px-4 py-3 md:block md:px-6 md:py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
              <Building2 className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold">Competitors mentions</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Posts where a competitor promoted their tool
              </p>
            </div>
          </div>
          <div className="hidden text-right sm:block">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Competitor posts
            </p>
            <p className="text-sm font-semibold">
              {competitorPostsCount}{" "}
              {competitorPostsCount === 1 ? "post" : "posts"}
            </p>
          </div>
        </div>
      </div>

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
                      Please log in to view competitor mentions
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
                  onClick={() => {
                    // Reuse the same pricing modal behavior as /dashboard by
                    // navigating there with openPricing=1.
                    window.location.href = "/dashboard?openPricing=1";
                  }}
                >
                  Keep monitoring competitors
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : error ? (
          <div className="h-full flex items-center justify-center p-4">
            <Card className="max-w-md w-full">
              <CardContent className="pt-6 pb-6 space-y-4 text-center">
                <div className="flex flex-col items-center gap-2">
                  <p className="text-base font-semibold">
                    Couldn’t load competitor mentions
                  </p>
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
        ) : (
          <>
            <div className="h-full min-h-0 lg:hidden">
              <div className="grid h-full min-h-0 gap-0 overflow-hidden grid-cols-1">
                <div
                  className={
                    selectedLeadId
                      ? "hidden h-full min-h-0 overflow-y-auto scrollbar-hidden"
                      : "h-full min-h-0 overflow-y-auto scrollbar-hidden"
                  }
                >
                  <div className="border-b bg-secondary/30 px-4 py-3 md:hidden">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
                          <Building2 className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <h1 className="text-xl font-bold">Competitors mentions</h1>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Posts where a competitor promoted their tool
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          Competitor posts
                        </p>
                        <p className="text-sm font-semibold">
                          {competitorPostsCount}{" "}
                          {competitorPostsCount === 1 ? "post" : "posts"}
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
                      emptyStateMessage="No competitors found"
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
                      hideReplyGenerator
                      analysisLabel="Summary"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="hidden h-full min-h-0 lg:block">
              <ResizableLeadLayout
                leads={leads}
                loading={loading}
                selectedLeadId={selectedLeadId}
                onLeadSelect={setSelectedLeadId}
                emptyStateMessage="No competitors found"
                onLeadDeleted={(leadId) => {
                  setLeads((prev) => prev.filter((lead) => lead.id !== leadId));
                  if (selectedLeadId === leadId) {
                    setSelectedLeadId(null);
                  }
                }}
                onCloseDetail={() => setSelectedLeadId(null)}
                onStatusChange={handleStatusChange}
                hideReplyInDetail
                analysisLabel="Summary"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
