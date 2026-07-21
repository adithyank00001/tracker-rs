"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { Post } from "@/types";
import { Bookmark, Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  deleteLead,
  markLeadAsSeen,
  markLeadAsSaved,
} from "@/app/actions/leads";
import RedditLogo from "@/app/Reddit_Logo.png";

interface LeadCardProps {
  lead: Post;
  isSelected?: boolean;
  onClick?: () => void;
  onDeleted?: () => void;
  onStatusChange?: () => void;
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

/**
 * Truncate text to a maximum length with ellipsis
 */
function truncateText(text: string, maxLength: number = 60): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + "...";
}

export function LeadCard({
  lead,
  isSelected = false,
  onClick,
  onDeleted,
  onStatusChange,
}: LeadCardProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [isSeen, setIsSeen] = useState(lead.is_seen ?? false);
  const [isSaved, setIsSaved] = useState(lead.is_saved ?? false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const toastIdRef = useRef<string | number | null>(null);

  // Update local state when lead prop changes
  useEffect(() => {
    setIsSeen(lead.is_seen ?? false);
    setIsSaved(lead.is_saved ?? false);
  }, [lead.is_seen, lead.is_saved]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent card click

    // Immediately hide the card
    setIsVisible(false);

    // Show toast with undo button
    const toastId = toast("Lead deleted.", {
      action: {
        label: "Undo",
        onClick: handleUndo,
      },
      duration: 5000,
    });
    toastIdRef.current = toastId;

    // Start 5-second timer
    timeoutRef.current = setTimeout(async () => {
      // Permanently delete from database
      const result = await deleteLead(lead.id);
      if (result.success) {
        // Notify parent to remove from list
        onDeleted?.();
      } else {
        // If deletion failed, show error and restore card
        toast.error(result.error || "Failed to delete lead");
        setIsVisible(true);
      }
    }, 5000);
  };

  const handleUndo = () => {
    // Clear the timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    // Restore card visibility
    setIsVisible(true);

    // Dismiss the toast
    if (toastIdRef.current !== null) {
      toast.dismiss(toastIdRef.current);
      toastIdRef.current = null;
    }
  };

  const handleMarkSeen = async (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent card click

    // Optimistic update
    const previousSeen = isSeen;
    setIsSeen(!previousSeen);

    try {
      const result = await markLeadAsSeen(lead.id);
      if (result.success) {
        setIsSeen(result.is_seen ?? !previousSeen);
        toast.success(result.is_seen ? "Marked as seen" : "Removed from seen");
        onStatusChange?.();
      } else {
        // Rollback on error
        setIsSeen(previousSeen);
        toast.error(result.error || "Failed to update seen status");
      }
    } catch (error) {
      // Rollback on error
      setIsSeen(previousSeen);
      toast.error("Failed to update seen status");
    }
  };

  const handleMarkSaved = async (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent card click

    // Optimistic update
    const previousSaved = isSaved;
    setIsSaved(!previousSaved);

    try {
      const result = await markLeadAsSaved(lead.id);
      if (result.success) {
        setIsSaved(result.is_saved ?? !previousSaved);
        toast.success(result.is_saved ? "Saved" : "Removed from saved");
        onStatusChange?.();
      } else {
        // Rollback on error
        setIsSaved(previousSaved);
        toast.error(result.error || "Failed to update saved status");
      }
    } catch (error) {
      // Rollback on error
      setIsSaved(previousSaved);
      toast.error("Failed to update saved status");
    }
  };

  // Don't render if not visible
  if (!isVisible) {
    return null;
  }

  return (
    <Card
      className={cn(
        "cursor-pointer border border-border/60 bg-secondary/40 px-4 py-3 transition-all hover:bg-secondary/60 hover:shadow-md",
        "rounded-xl",
        isSelected && "ring-2 ring-primary border-primary",
      )}
      onClick={onClick}
    >
      <CardContent className="p-0">
        <div className="flex items-start gap-3">
          {/* Main content column */}
          <div className="flex-1 space-y-2">
            {/* Top row: subreddit pill + action icons */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-muted/70 px-2.5 py-1">
                <span className="relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full bg-[#FF4500]">
                  <Image
                    src={RedditLogo}
                    alt="Reddit"
                    className="h-4 w-4 object-contain"
                  />
                </span>
                <span className="text-xs font-medium leading-none">
                  r/{lead.subreddit}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-7 w-7",
                    isSeen
                      ? "text-primary hover:text-primary/80"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={handleMarkSeen}
                  aria-label={isSeen ? "Mark as unseen" : "Mark as seen"}
                >
                  {isSeen ? (
                    <div className="relative h-4 w-4">
                      <Check className="absolute h-4 w-4" />
                      <Check className="absolute h-4 w-4 translate-x-0.5 translate-y-0.5" />
                    </div>
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-7 w-7",
                    isSaved
                      ? "text-primary hover:text-primary/80"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={handleMarkSaved}
                  aria-label={isSaved ? "Remove from saved" : "Save lead"}
                >
                  <Bookmark
                    className={cn("h-4 w-4", isSaved && "fill-current")}
                  />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  onClick={handleDismiss}
                  aria-label="Dismiss lead"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Title row */}
            <h3 className="text-sm font-semibold leading-snug md:text-base">
              {truncateText(lead.title, 80)}
            </h3>

            {/* Meta row */}
            <div className="text-xs text-muted-foreground">
              <span>Posted {formatRelativeTime(lead.created_utc)}</span>
            </div>

            {/* Intent row (under time) */}
            {lead.intent_tags && lead.intent_tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="shrink-0">Intent:</span>
                {lead.intent_tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="outline"
                    className="text-[11px] font-semibold rounded-full border-emerald-500/40 bg-emerald-500/15 text-emerald-400 shadow-sm"
                  >
                    {tag}
                  </Badge>
                ))}
              </div>
            )}

            {/* SEO opportunity badge */}
            {lead.is_seo_opportunity === true && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="shrink-0">SEO:</span>
                <Badge
                  variant="outline"
                  className="text-[11px] font-semibold rounded-full border-orange-500/40 bg-orange-500/15 text-orange-300 shadow-sm"
                >
                  SEO opportunity
                </Badge>
              </div>
            )}
          </div>

          {/* Score pill */}
          {lead.opportunity_score !== null &&
            lead.opportunity_score !== undefined && (
              <div className="flex items-start">
                <Badge
                  className={cn(
                    "ml-auto rounded-full border px-3 py-1 text-xs font-semibold",
                    getScoreBadgeStyle(lead.opportunity_score),
                  )}
                >
                  {lead.opportunity_score}
                </Badge>
              </div>
            )}
        </div>
      </CardContent>
    </Card>
  );
}
