"use client";

import { Group, Panel, Separator } from "react-resizable-panels";
import type { Post } from "@/types";
import { LeadFeed } from "@/components/dashboard/LeadFeed";
import { LeadDetail } from "@/components/dashboard/LeadDetail";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface ResizableLeadLayoutProps {
  leads: Post[];
  loading: boolean;
  selectedLeadId: string | null;
  onLeadSelect: (leadId: string) => void;
  onLeadDeleted: (leadId: string) => void;
  onCloseDetail: () => void;
  onStatusChange?: () => void;
  /** When true, LeadDetail will not show the reply draft/generator section (e.g. Competitor mentions page). */
  hideReplyInDetail?: boolean;
  /** Custom label for the ai_analysis section in LeadDetail. Defaults to "Why this lead?" */
  analysisLabel?: string;
   /** Optional custom message for the empty state when there are no leads. Defaults to "No leads found". */
  emptyStateMessage?: string;
}

export function ResizableLeadLayout({
  leads,
  loading,
  selectedLeadId,
  onLeadSelect,
  onLeadDeleted,
  onCloseDetail,
  onStatusChange,
  hideReplyInDetail,
  analysisLabel,
  emptyStateMessage,
}: ResizableLeadLayoutProps) {
  const showDetail = Boolean(selectedLeadId);

  // When no lead is selected, show only the lead list (full width)
  if (!showDetail) {
    return (
      <Group orientation="horizontal" className="flex h-full min-h-0">
        <Panel minSize={30} defaultSize={100} className="h-full min-h-0">
          <div className="h-full min-h-0 overflow-y-auto scrollbar-hidden border-r">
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
                onLeadSelect={onLeadSelect}
                onLeadDeleted={onLeadDeleted}
                onStatusChange={onStatusChange}
                emptyStateMessage={emptyStateMessage}
              />
            )}
          </div>
        </Panel>
      </Group>
    );
  }

  // When a lead is selected, show resizable list + detail
  return (
    <Group orientation="horizontal" className="flex h-full min-h-0">
      {/* Left: Lead list */}
      <Panel minSize={30} defaultSize={55} className="h-full min-h-0">
        <div className="h-full min-h-0 overflow-y-auto scrollbar-hidden border-r">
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
              onLeadSelect={onLeadSelect}
              onLeadDeleted={onLeadDeleted}
              emptyStateMessage={emptyStateMessage}
            />
          )}
        </div>
      </Panel>

      {/* Resize handle */}
      <Separator className="group relative flex w-[3px] cursor-col-resize items-stretch bg-transparent">
        {/* Enlarged invisible hit area */}
        <div className="pointer-events-auto absolute inset-y-0 -left-1 -right-1" />
        {/* Visible slim bar */}
        <div className="pointer-events-none mx-auto h-full w-[2px] rounded-full bg-border/60 transition-colors group-hover:bg-border/90" />
      </Separator>

      {/* Right: Lead detail */}
      <Panel minSize={30} defaultSize={45} className="h-full min-h-0">
        <div className="flex h-full min-h-0 flex-col overflow-y-auto scrollbar-hidden px-4 py-4">
          <LeadDetail leadId={selectedLeadId!} onClose={onCloseDetail} hideReplyGenerator={hideReplyInDetail} analysisLabel={analysisLabel} />
        </div>
      </Panel>
    </Group>
  );
}
