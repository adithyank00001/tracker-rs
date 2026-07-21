"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface ReplyDraftSectionProps {
  replyDraft: string | null | undefined;
  redditUrl: string;
  leadId: string;
  /** Called when a reply is generated so the parent can update lead state */
  onReplyGenerated?: (reply: string) => void;
}

export function ReplyDraftSection({
  replyDraft,
  redditUrl,
  leadId,
  onReplyGenerated,
}: ReplyDraftSectionProps) {
  const [copied, setCopied] = useState(false);
  const [draftText, setDraftText] = useState(replyDraft || "");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [aiRepliesLimit, setAiRepliesLimit] = useState<number | null>(null);
  const [aiRepliesUsed, setAiRepliesUsed] = useState<number | null>(null);

  // Sync draftText with replyDraft prop when it changes
  useEffect(() => {
    if (replyDraft && replyDraft.trim().length > 0) {
      setDraftText(replyDraft);
    }
  }, [replyDraft]);

  // Fetch AI reply limits so we can disable generation when the user hits the cap (subs_1).
  useEffect(() => {
    async function fetchLimits() {
      try {
        const res = await fetch("/api/limits");
        if (!res.ok) return;
        const data = await res.json();
        setAiRepliesLimit(
          typeof data.aiRepliesLimit === "number" ? data.aiRepliesLimit : null,
        );
        setAiRepliesUsed(
          typeof data.aiRepliesUsed === "number" ? data.aiRepliesUsed : null,
        );
      } catch (error) {
        console.error("Error fetching limits in ReplyDraftSection:", error);
      }
    }
    fetchLimits();
  }, []);

  const hasDraft =
    (replyDraft && replyDraft.trim().length > 0) || draftText.trim().length > 0;

  const isAtReplyLimit =
    aiRepliesLimit !== null &&
    aiRepliesUsed !== null &&
    aiRepliesUsed >= aiRepliesLimit;

  const handleGenerateDraft = async () => {
    setGenerating(true);
    setGenerateError(null);
    try {
      const res = await fetch("/api/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId }),
      });
      const raw = await res.text();
      let data: { error?: string; reply?: string } = {};
      if (raw) {
        try {
          data = JSON.parse(raw) as { error?: string; reply?: string };
        } catch {
          setGenerateError(
            res.status === 401
              ? "Please log in again, then try generating the draft."
              : res.status >= 500
                ? `Server error (${res.status}). If you are the app owner, check AI API keys in .env and server logs.`
                : `Something went wrong (${res.status}). Please try again.`,
          );
          return;
        }
      }
      if (!res.ok) {
        const message =
          res.status === 429
            ? "Too many requests. Please try again in a minute."
            : res.status === 401
              ? data?.error ||
                "Please log in again, then try generating the draft."
              : (data?.error && String(data.error).trim()) ||
                (res.status === 403
                  ? data?.error ||
                    "You may not have access or you hit your reply limit."
                  : `Request failed (${res.status}). Please try again.`);
        setGenerateError(message);
        return;
      }
      const reply = data.reply ?? "";
      setDraftText(reply);
      onReplyGenerated?.(reply);
      // If we have a finite limit, bump local used count so the UI stays roughly in sync.
      if (aiRepliesLimit !== null && aiRepliesUsed !== null) {
        setAiRepliesUsed(aiRepliesUsed + 1);
      }
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : "Failed to generate draft"
      );
    } finally {
      setGenerating(false);
    }
  };

  // No draft yet: show Generate Draft button
  if (!hasDraft) {
    return (
      <div className="pt-3 border-t bg-background p-4 rounded-md">
        <p className="text-sm font-semibold mb-2">Draft Reply</p>
        <p className="text-xs text-muted-foreground mb-3">
          Generate an AI draft tailored to this post and your product, then edit
          as needed.
        </p>
        <Button
          onClick={handleGenerateDraft}
          disabled={generating || isAtReplyLimit}
          variant="default"
          size="sm"
          className="bg-orange-500 hover:bg-orange-600 text-white"
        >
          {generating ? "Generating…" : "Generate Draft"}
        </Button>
        {isAtReplyLimit && (
          <p className="text-xs text-destructive mt-2">
            100 replies limit completed
          </p>
        )}
        {generateError && (
          <p className="text-xs text-destructive mt-2">{generateError}</p>
        )}
      </div>
    );
  }

  const handleCopyAndOpen = async () => {
    try {
      await navigator.clipboard.writeText(draftText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      window.open(redditUrl, "_blank", "noopener,noreferrer");
    } catch {
      alert("Failed to copy to clipboard. Please copy manually.");
    }
  };

  return (
    <div className="pt-3 border-t bg-background p-4 rounded-md space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Draft Reply</p>
          <p className="text-xs text-muted-foreground">
            This is your editable AI draft. Tweak it before posting on Reddit.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={handleGenerateDraft}
            disabled={generating || isAtReplyLimit}
            variant="outline"
            size="sm"
            className="bg-white text-black hover:bg-gray-100 border border-border dark:bg-white dark:text-black dark:hover:bg-gray-200"
          >
            {generating ? "Regenerating…" : "Regenerate Draft"}
          </Button>
          <Button
            onClick={handleCopyAndOpen}
            variant="default"
            size="sm"
            className="bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white hover:opacity-90 shadow-sm"
          >
            {copied ? "✓ Copied!" : "Copy & Open Reddit"}
          </Button>
        </div>
      </div>
      {generateError && (
        <p className="text-xs text-destructive">{generateError}</p>
      )}
      <Textarea
        value={draftText}
        onChange={(e) => setDraftText(e.target.value)}
        rows={10}
        className="h-48 resize-none"
        placeholder="Reply draft will appear here..."
      />
    </div>
  );
}
