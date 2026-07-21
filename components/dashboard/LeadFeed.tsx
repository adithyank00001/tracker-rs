"use client";

import { useState, useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LeadCard } from "./LeadCard";
import type { Post } from "@/types";
import { Inbox, ArrowUpDown, Filter, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Intent tags used for filtering – must match Worker 2 / DB values */
export const INTENT_TAGS = [
  "Sales Potential",
  "Pain Point",
  "Competitor Switch",
  "Marketing Potential",
  "Educational Marketing",
  "Future Buyer Signal",
  "General Discussion",
  "Competitor Mention",
] as const;

type SortOption = "newest" | "oldest";
type MatchOption = "best" | "lowest" | null;

interface LeadFeedProps {
  leads: Post[];
  selectedLeadId?: string | null;
  onLeadSelect?: (leadId: string) => void;
  onLeadDeleted?: (leadId: string) => void;
  onStatusChange?: () => void;
  /** Optional custom message for the empty state when there are no leads. Defaults to "No leads found". */
  emptyStateMessage?: string;
}

export function LeadFeed({
  leads,
  selectedLeadId,
  onLeadSelect,
  onLeadDeleted,
  onStatusChange,
  emptyStateMessage = "No leads found",
}: LeadFeedProps) {
  const [sortOption, setSortOption] = useState<SortOption>("newest");
  const [matchOption, setMatchOption] = useState<MatchOption>(null);
  const [selectedIntentTags, setSelectedIntentTags] = useState<string[]>([]);
  const [seoOnly, setSeoOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "seen" | "saved">(
    "all",
  );

  // Sort leads based on selected options
  const sortedLeads = useMemo(() => {
    const leadsCopy = [...leads];

    return leadsCopy.sort((a, b) => {
      // First priority: Match sorting (if selected)
      if (matchOption === "best") {
        const scoreA = a.opportunity_score ?? 0;
        const scoreB = b.opportunity_score ?? 0;
        if (scoreA !== scoreB) {
          return scoreB - scoreA; // Higher score first
        }
      } else if (matchOption === "lowest") {
        const scoreA = a.opportunity_score ?? 0;
        const scoreB = b.opportunity_score ?? 0;
        if (scoreA !== scoreB) {
          return scoreA - scoreB; // Lower score first
        }
      }

      // Second priority: Date sorting
      if (sortOption === "newest") {
        return b.created_utc - a.created_utc; // Newer first
      } else {
        return a.created_utc - b.created_utc; // Older first
      }
    });
  }, [leads, sortOption, matchOption]);

  // Filter by intent (OR: lead must have at least one of the selected tags) and status
  const filteredLeads = useMemo(() => {
    let filtered = sortedLeads;

    // Apply intent filter
    if (selectedIntentTags.length > 0) {
      filtered = filtered.filter((lead) => {
        const tags = lead.intent_tags ?? [];
        return selectedIntentTags.some((t) => tags.includes(t));
      });
    }

    // Apply SEO filter
    if (seoOnly) {
      filtered = filtered.filter((lead) => lead.is_seo_opportunity === true);
    }

    // Apply status filter
    if (statusFilter === "seen") {
      // Show only seen leads
      filtered = filtered.filter((lead) => lead.is_seen === true);
    } else if (statusFilter === "saved") {
      // Show only saved leads
      filtered = filtered.filter((lead) => lead.is_saved === true);
    } else {
      // When statusFilter is "all", hide leads that are seen or saved from main inbox
      filtered = filtered.filter((lead) => {
        const isSeen = lead.is_seen === true;
        const isSaved = lead.is_saved === true;
        // Hide if marked as seen or saved (keep only unseen and unsaved leads)
        return !isSeen && !isSaved;
      });
    }

    return filtered;
  }, [sortedLeads, selectedIntentTags, statusFilter, seoOnly]);

  /** Default filters: status "all", no intent tags, match "Latest", sort "newest" */
  const hasNonDefaultFilters =
    selectedIntentTags.length > 0 ||
    statusFilter !== "all" ||
    seoOnly ||
    matchOption !== null ||
    sortOption !== "newest";

  const clearIntentFilter = () => {
    setSelectedIntentTags([]);
    setStatusFilter("all");
    setSeoOnly(false);
  };

  const getIntentFilterLabel = () => {
    if (selectedIntentTags.length === 0) return "All";
    if (selectedIntentTags.length <= 2) return selectedIntentTags.join(", ");
    return `${selectedIntentTags.length} selected`;
  };

  const getSortLabel = (option: SortOption): string => {
    switch (option) {
      case "newest":
        return "Newest";
      case "oldest":
        return "Oldest";
      default:
        return "Newest";
    }
  };

  const getMatchLabel = (option: MatchOption): string => {
    switch (option) {
      case "best":
        return "Best Match";
      case "lowest":
        return "Lowest Match";
      default:
        return "Latest";
    }
  };

  const hasLeads = leads.length > 0;
  const hasFilteredResults = filteredLeads.length > 0;

  if (!hasLeads) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <Inbox className="h-12 w-12 text-muted-foreground mb-4" />
        <p className="text-muted-foreground">{emptyStateMessage}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Unified Filters (Intent + Sort) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-secondary/30 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Main filters dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none"
              >
                <Filter className="mr-2 h-4 w-4" />
                Filters
                <ChevronDown className="ml-2 h-4 w-4" />
                {hasNonDefaultFilters && (
                  <span
                    className="ml-2 inline-block h-2 w-2 rounded-full bg-orange-500"
                    aria-label="Filters active (non-default)"
                  />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72 p-3 space-y-4">
              {/* Status filter - Button group */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Status
                </p>
                <div className="flex justify-center">
                  <div className="inline-flex rounded-lg border border-input bg-muted/50 p-1 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className={cn(
                        "px-4 py-1.5 text-sm font-medium transition-all",
                        "rounded-l-md rounded-r-none",
                        statusFilter === "all"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                      )}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("seen")}
                      className={cn(
                        "px-4 py-1.5 text-sm font-medium transition-all",
                        "rounded-none",
                        statusFilter === "seen"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                      )}
                    >
                      Seen
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("saved")}
                      className={cn(
                        "px-4 py-1.5 text-sm font-medium transition-all",
                        "rounded-r-md rounded-l-none",
                        statusFilter === "saved"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                      )}
                    >
                      Saved
                    </button>
                  </div>
                </div>
              </div>

              <DropdownMenuSeparator />

              {/* Intent pseudo-select */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Intent
                </p>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-between"
                    >
                      <span className="truncate">{getIntentFilterLabel()}</span>
                      <ChevronDown className="ml-2 h-4 w-4 opacity-70" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuItem onClick={clearIntentFilter}>
                      All
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {INTENT_TAGS.map((tag) => (
                      <DropdownMenuCheckboxItem
                        key={tag}
                        checked={selectedIntentTags.includes(tag)}
                        onCheckedChange={(checked) => {
                          setSelectedIntentTags((prev) =>
                            checked
                              ? [...prev, tag]
                              : prev.filter((t) => t !== tag),
                          );
                        }}
                      >
                        {tag}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <DropdownMenuSeparator />

              {/* Match pseudo-select */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Match
                </p>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-between"
                    >
                      <span>{getMatchLabel(matchOption)}</span>
                      <ChevronDown className="ml-2 h-4 w-4 opacity-70" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuItem onClick={() => setMatchOption(null)}>
                      Latest
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setMatchOption("best")}>
                      Best Match
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setMatchOption("lowest")}>
                      Lowest Match
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <DropdownMenuSeparator />

              {/* Sort by pseudo-select */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Sort By
                </p>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-between"
                    >
                      <span>{getSortLabel(sortOption)}</span>
                      <ChevronDown className="ml-2 h-4 w-4 opacity-70" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuItem onClick={() => setSortOption("newest")}>
                      Newest
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSortOption("oldest")}>
                      Oldest
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* SEO opportunity toggle as a separate button */}
          <Button
            type="button"
            variant={seoOnly ? "default" : "outline"}
            size="sm"
            className={cn(
              "text-xs font-medium flex-1 sm:flex-none",
              seoOnly
                ? "bg-orange-500 text-white hover:bg-orange-600"
                : "border-orange-500/40 text-orange-500 hover:bg-orange-50",
            )}
            onClick={() => setSeoOnly((prev) => !prev)}
          >
            SEO opportunities
          </Button>
        </div>
        <div className="flex items-center gap-3">
          {hasNonDefaultFilters && (
            <span className="text-xs text-muted-foreground">
              {filteredLeads.length} of {leads.length} leads
            </span>
          )}
        </div>
      </div>

      {/* Lead List or empty filter state */}
      {!hasFilteredResults ? (
        <div className="flex flex-col items-center justify-center flex-1 p-8 text-center">
          <Filter className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-muted-foreground font-medium">
            No leads match the selected filters
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Try clearing filters or choose different options.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={clearIntentFilter}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <ScrollArea className="flex-1">
          <div className="space-y-3 p-4">
            {filteredLeads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                isSelected={selectedLeadId === lead.id}
                onClick={() => onLeadSelect?.(lead.id)}
                onDeleted={() => {
                  onLeadDeleted?.(lead.id);
                }}
                onStatusChange={onStatusChange}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
