"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { createClient } from "@/utils/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { ReplyDraftSection } from "@/components/ReplyDraftSection";
import { RedditPostContent } from "@/components/dashboard/RedditPostContent";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { Post } from "@/types";
import { AlertCircle, ExternalLink, X } from "lucide-react";
import RedditLogo from "@/app/Reddit_Logo.png";

interface LeadDetailProps {
  leadId: string;
  onClose?: () => void;
  /** When true, the reply draft / generator section is not shown (e.g. on Competitor mentions page). */
  hideReplyGenerator?: boolean;
  /** Custom label for the ai_analysis section. Defaults to "Why this lead?" */
  analysisLabel?: string;
}

/**
 * Get the badge variant and styling for opportunity score
 * Theme-aware colors that work in both light and dark mode
 */
function getScoreBadgeStyle(score: number | null | undefined): string {
  if (score === null || score === undefined) return "";

  if (score > 80) {
    return "bg-green-500/15 text-green-400 border-green-500/25";
  }
  if (score > 50) {
    return "bg-yellow-500/15 text-yellow-300 border-yellow-500/25";
  }
  return "bg-red-500/15 text-red-400 border-red-500/25";
}

/** Remove internal labels (Type, Relevance, Opportunity, X/100, unknown) from analysis text so we don't show them in the UI. */
function stripAnalysisMetadata(text: string | null | undefined): string {
  if (!text || typeof text !== "string") return "";
  const lines = text.trim().split(/\r?\n/);
  const skip = new Set(["Relevance", "Opportunity", "Type", "unknown"]);
  const filtered = lines.filter((line) => {
    const t = line.trim();
    if (!t) return false;
    if (skip.has(t)) return false;
    if (/^\d+\/100$/.test(t)) return false;
    return true;
  });
  return filtered.join("\n").replace(/\n{2,}/g, "\n").trim();
}

export function LeadDetail({
  leadId,
  onClose,
  hideReplyGenerator,
  analysisLabel = "Why this lead?",
}: LeadDetailProps) {
  const [lead, setLead] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    async function fetchLead() {
      if (!leadId) return;

      setLoading(true);
      setError(null);

      try {
        const { data, error: fetchError } = await supabase
          .from("leads")
          .select("*")
          .eq("id", leadId)
          .single();

        if (fetchError) {
          console.warn("Error fetching lead, treating as not found", {
            message: (fetchError as any)?.message ?? "Unknown error",
            code: (fetchError as any)?.code,
          });
          setError("Failed to load lead details");
          return;
        }

        setLead(data as Post);
      } catch (err) {
        console.warn("Unexpected error fetching lead", {
          message: (err as any)?.message ?? String(err),
        });
        setError("An unexpected error occurred");
      } finally {
        setLoading(false);
      }
    }

    fetchLead();
  }, [leadId, supabase]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
        <Separator />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col items-center justify-center text-center space-y-2">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <p className="text-sm font-medium text-foreground">
              {error || "Lead not found"}
            </p>
            <p className="text-xs text-muted-foreground">
              Please try selecting another lead
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Optional close button for desktop/detail panel */}
      {onClose && (
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-background/60 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            aria-label="Close lead details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header Section */}
      <div className="space-y-3">
        {/* Intent + score row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Intent:</span>
            {lead.intent_tags?.map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="text-xs font-semibold rounded-full border-emerald-500/40 bg-emerald-500/15 text-emerald-400 shadow-sm"
              >
                {tag}
              </Badge>
            ))}
            {lead.is_seo_opportunity === true && (
              <Badge
                variant="outline"
                className="text-xs font-semibold rounded-full border-orange-500/40 bg-orange-500/15 text-orange-300 shadow-sm"
              >
                SEO opportunity
              </Badge>
            )}
          </div>
          {lead.opportunity_score !== null &&
            lead.opportunity_score !== undefined && (
              <Badge
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold",
                  getScoreBadgeStyle(lead.opportunity_score),
                )}
              >
                Score: {lead.opportunity_score}
              </Badge>
            )}
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="w-full sm:w-auto"
        >
          <a
            href={lead.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2"
          >
            <ExternalLink className="h-4 w-4" />
            View on Reddit
          </a>
        </Button>
      </div>

      <Separator />

      {/* Post Body */}
      <Card className="overflow-hidden border border-border/60 bg-secondary/40">
        <CardContent className="max-h-[500px] overflow-y-auto scrollbar-hidden p-4 md:p-5">
          {/* Top meta row: subreddit + time/author */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <div className="inline-flex items-center gap-2 rounded-full bg-muted/70 px-2.5 py-1">
              <span className="relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full bg-[#FF4500]">
                <Image
                  src={RedditLogo}
                  alt="Reddit"
                  className="h-4 w-4 object-contain"
                />
              </span>
              <span className="text-xs font-medium text-foreground">
                r/{lead.subreddit}
              </span>
            </div>
            <span>
              Posted {formatRelativeTime(lead.created_utc)} • by{" "}
              {(() => {
                const raw = (lead.author ?? "").trim();
                if (raw.startsWith("/u/")) return "u/" + raw.slice(3);
                if (raw.startsWith("u/")) return raw;
                return "u/" + raw;
              })()}
            </span>
          </div>

          {/* Divider line like Reddit card */}
          <div className="mt-3 h-px w-full bg-border/40" />

          {/* Title + body */}
          <h2 className="mt-4 text-lg font-semibold leading-snug">
            {lead.title}
          </h2>
          <div className="mt-3 text-sm leading-relaxed">
            <RedditPostContent content={lead.body} />
          </div>
        </CardContent>
      </Card>

      {/* Why this lead? (ai_analysis from Worker 2) — Type/Relevance/Opportunity lines hidden */}
      {lead.ai_analysis && stripAnalysisMetadata(lead.ai_analysis) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{analysisLabel}</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[400px] overflow-y-auto scrollbar-hidden">
            <RedditPostContent
              content={stripAnalysisMetadata(lead.ai_analysis)}
              className="text-muted-foreground"
            />
          </CardContent>
        </Card>
      )}

      {/* Suggested Angle — only show when we have a distinct angle (not a duplicate of ai_analysis) */}
      {lead.suggested_angle &&
        lead.suggested_angle.trim() !== "" &&
        lead.suggested_angle.trim() !== (lead.ai_analysis || "").trim() && (
          <Card className="bg-muted/50">
            <CardHeader>
              <CardTitle className="text-base">Suggested Angle</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[400px] overflow-y-auto scrollbar-hidden">
              <RedditPostContent
                content={lead.suggested_angle}
                className="text-muted-foreground"
              />
            </CardContent>
          </Card>
        )}

      {/* Reply Draft Section - hidden on e.g. Competitor mentions page */}
      {!hideReplyGenerator && (
        <ReplyDraftSection
          replyDraft={lead.ai_reply}
          redditUrl={lead.url}
          leadId={lead.id}
          onReplyGenerated={(reply) =>
            setLead((prev) => (prev ? { ...prev, ai_reply: reply } : null))
          }
        />
      )}
    </div>
  );
}
