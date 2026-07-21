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
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  FileText,
  Mic,
  Loader2,
  CheckCircle2,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AI_USE_CASES } from "@/lib/ai-config";
import {
  generateSimulatedPost,
  saveVoiceExamplesFinal,
  updateReplyMode,
} from "@/app/actions/voice-training";
import { RedditPostContent } from "@/components/dashboard/RedditPostContent";
import { cn } from "@/lib/utils";

const MAX_VOICE_EXAMPLES = AI_USE_CASES.REPLY_GENERATOR.maxVoiceSamples;
const MIN_VOICE_SAMPLE_CHARS = AI_USE_CASES.REPLY_GENERATOR.minVoiceSampleChars;
// Reddit Logo SVG Component (Snoo - Reddit's mascot)
function RedditLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Orange circle background */}
      <circle cx="10" cy="10" r="10" fill="#FF4500" />
      {/* Reddit alien face (Snoo) */}
      {/* Head outline */}
      <ellipse cx="10" cy="9" rx="6" ry="6" fill="white" />
      {/* Eyes */}
      <circle cx="7.5" cy="8" r="1.2" fill="#FF4500" />
      <circle cx="12.5" cy="8" r="1.2" fill="#FF4500" />
      {/* Smile */}
      <path
        d="M7 11 Q10 13 13 11"
        stroke="#FF4500"
        strokeWidth="1.2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Antenna */}
      <circle cx="10" cy="4" r="1.5" fill="white" />
      <line
        x1="10"
        y1="3"
        x2="10"
        y2="5.5"
        stroke="white"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface ReplyIntelligenceProps {
  initialMode?: "custom" | "voice";
  initialCustomInstructions?: string;
  initialVoiceExamples?: string[];
  onSave?: () => void;
}

export function ReplyIntelligence({
  initialMode = "custom",
  initialCustomInstructions = "",
  initialVoiceExamples = [],
  onSave,
}: ReplyIntelligenceProps) {
  const [mode, setMode] = useState<"custom" | "voice">(initialMode);
  const [customInstructions, setCustomInstructions] = useState(
    initialCustomInstructions,
  );
  // Limit voice examples in UI to match training limit from ai-config
  const [voiceExamples, setVoiceExamples] = useState<string[]>(
    Array.isArray(initialVoiceExamples)
      ? initialVoiceExamples.slice(0, MAX_VOICE_EXAMPLES)
      : [],
  );
  // Track if samples have been saved to database (if initialVoiceExamples had any, they came from DB)
  const [samplesSavedToDb, setSamplesSavedToDb] = useState<boolean>(
    Array.isArray(initialVoiceExamples) && initialVoiceExamples.length > 0,
  );
  const [currentPost, setCurrentPost] = useState<{
    title: string;
    body: string;
    subreddit?: string;
  } | null>(null);
  const [replyInput, setReplyInput] = useState("");
  const [isGeneratingPost, setIsGeneratingPost] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingExample, setIsSavingExample] = useState(false);

  const generateNewPost = async () => {
    setIsGeneratingPost(true);
    try {
      const result = await generateSimulatedPost();
      if (result.success && result.post) {
        setCurrentPost(result.post);
        setReplyInput("");
      } else {
        toast.error(result.error || "Failed to generate post");
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsGeneratingPost(false);
    }
  };

  const handleSaveCustomInstructions = async () => {
    setIsSaving(true);
    try {
      const result = await updateReplyMode("custom", customInstructions);
      if (result.success) {
        toast.success("Custom instructions saved!");
        if (onSave) {
          onSave();
        }
      } else {
        toast.error(result.error || "Failed to save instructions");
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveVoiceExample = async (e?: React.MouseEvent) => {
    // Prevent any form submission or page refresh
    e?.preventDefault();
    e?.stopPropagation();

    const trimmedReply = replyInput.trim();

    if (!trimmedReply || trimmedReply.length < MIN_VOICE_SAMPLE_CHARS) {
      toast.error(
        `Please enter a reply (at least ${MIN_VOICE_SAMPLE_CHARS} characters)`,
      );
      return;
    }

    setIsSavingExample(true);
    try {
      const updatedExamples = [...voiceExamples, trimmedReply];
      setVoiceExamples(updatedExamples);
      setReplyInput("");

      // Only save to database when we have the full set of samples.
      // Before that, keep everything in browser state only.
      if (updatedExamples.length >= MAX_VOICE_EXAMPLES) {
        const result = await saveVoiceExamplesFinal(updatedExamples);
        if (!result.success) {
          toast.error(result.error || "Failed to save training examples");
          // Revert state if save failed
          setVoiceExamples(voiceExamples);
        } else {
          toast.success(
            `Training saved! All ${MAX_VOICE_EXAMPLES} samples are now stored.`,
          );
          setSamplesSavedToDb(true);
          onSave?.();
        }
      } else {
        toast.success("Example saved! Generating new post...");
        await generateNewPost();
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsSavingExample(false);
    }
  };

  const handleDeleteVoiceExample = async (index: number) => {
    // Calculate the updated array first
    const updated = voiceExamples.filter((_, i) => i !== index);

    // Update state
    setVoiceExamples(updated);

    // If training was previously complete and now drops below target,
    // reset the current post + reply so the user can start a fresh sample.
    if (updated.length < MAX_VOICE_EXAMPLES) {
      setCurrentPost(null);
      setReplyInput("");
    }

    // Always update database if samples were previously saved to DB
    // This ensures deletions persist even after page refresh
    if (samplesSavedToDb) {
      try {
        // Update database to reflect the deletion (even if it's now empty or has 1 sample)
        const result = await saveVoiceExamplesFinal(updated);
        if (!result.success) {
          toast.error(result.error || "Failed to update training examples");
          // Only revert state if we're not deleting the last sample
          // If deleting last sample, keep it deleted even if DB save fails
          // (user can add new samples if needed)
          if (updated.length > 0) {
            setVoiceExamples(voiceExamples);
          } else {
            // Last sample deleted - keep it deleted, mark as not saved to DB
            setSamplesSavedToDb(false);
            toast.info(
              "Sample removed from browser. Database update failed, but you can add new samples.",
            );
          }
        } else {
          toast.success("Sample removed. You can add a new one.");
          // If we now have 0 samples, mark as not saved to DB anymore
          if (updated.length === 0) {
            setSamplesSavedToDb(false);
          }
          onSave?.();
        }
      } catch (error) {
        toast.error("An unexpected error occurred");
        // Only revert if we're not deleting the last sample
        if (updated.length > 0) {
          setVoiceExamples(voiceExamples);
        } else {
          // Last sample deleted - keep it deleted
          setSamplesSavedToDb(false);
        }
      }
    } else {
      // Was only in browser state, no DB update needed
      toast.success("Sample removed. You can add a new one.");
    }
  };

  const isTrainingComplete = voiceExamples.length >= MAX_VOICE_EXAMPLES;

  return (
    <div className="space-y-6">
      {/* Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Custom Instructions Card */}
        <Card
          className={cn(
            "cursor-pointer transition-all hover:shadow-md",
            mode === "custom" && "ring-2 ring-primary border-primary",
          )}
          onClick={() => setMode("custom")}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <FileText className="h-6 w-6 text-primary" />
              <CardTitle className="text-lg">Custom Instructions</CardTitle>
            </div>
            <CardDescription>
              Write your own instructions for how replies should be generated
            </CardDescription>
          </CardHeader>
        </Card>

        {/* Voice Training Card */}
        <Card
          className={cn(
            "cursor-pointer transition-all hover:shadow-md",
            mode === "voice" && "ring-2 ring-primary border-primary",
          )}
          onClick={() => setMode("voice")}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <Mic className="h-6 w-6 text-primary" />
              <CardTitle className="text-lg">Train My Voice</CardTitle>
            </div>
            <CardDescription>
              Provide example replies to train the AI to match your style
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      {/* Active Section */}
      {mode === "custom" && (
        <Card>
          <CardHeader>
            <CardTitle>Custom Instructions</CardTitle>
            <CardDescription>
              Describe how you want replies to be generated. Be specific about
              tone, style, and approach.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              placeholder="Example: Always be friendly and helpful. Include a link to our product when relevant. Keep replies under 200 words..."
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              rows={6}
              className="resize-none"
            />
            {customInstructions.trim() !==
              (initialCustomInstructions || "").trim() && (
              <Button
                onClick={handleSaveCustomInstructions}
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Instructions"
                )}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {mode === "voice" && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Voice Training</CardTitle>
                <CardDescription>
                  Provide {MAX_VOICE_EXAMPLES} example replies to train the AI
                  to match your writing style
                </CardDescription>
              </div>
              <Badge variant={isTrainingComplete ? "default" : "secondary"}>
                Examples Collected: {voiceExamples.length}/{MAX_VOICE_EXAMPLES}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Saved examples list with delete option */}
            {voiceExamples.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm font-medium">Your samples</p>
                <div className="space-y-2">
                  {voiceExamples.map((example, index) => (
                    <div
                      key={index}
                      className="flex items-start gap-2 rounded-md border bg-muted/40 p-2"
                    >
                      <div className="text-xs text-muted-foreground mt-0.5 shrink-0">
                        Sample {index + 1}
                      </div>
                      <div className="flex-1 text-sm whitespace-pre-wrap">
                        {example}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        onClick={() => handleDeleteVoiceExample(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">
                          Delete sample {index + 1}
                        </span>
                      </Button>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  You can delete a sample to add a new one before saving your
                  training.
                </p>
              </div>
            )}

            {isTrainingComplete ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="font-medium">Training Complete!</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  You've successfully provided {MAX_VOICE_EXAMPLES} examples.
                  Your training is saved and the AI will use your style.
                </p>
              </div>
            ) : (
              <>
                {/* Generate Post Button */}
                {!currentPost && (
                  <div className="flex justify-center">
                    <Button
                      onClick={generateNewPost}
                      disabled={isGeneratingPost}
                      size="lg"
                      className="w-full sm:w-auto"
                    >
                      {isGeneratingPost ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Generating...
                        </>
                      ) : (
                        "Generate Reddit Post"
                      )}
                    </Button>
                  </div>
                )}

                {/* Simulated Reddit Post */}
                {currentPost && (
                  <div className="space-y-3">
                    <Card className="bg-card border">
                      <CardContent className="p-4">
                        {/* Reddit Header */}
                        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                          <RedditLogo className="h-4 w-4 shrink-0" />
                          <span className="font-medium">
                            r/{currentPost.subreddit || "webdev"}
                          </span>
                          <span className="text-muted-foreground">•</span>
                          <span className="text-muted-foreground">
                            Sample {voiceExamples.length + 1} of{" "}
                            {MAX_VOICE_EXAMPLES}
                          </span>
                        </div>

                        {/* Post Title */}
                        <h3 className="text-base font-semibold text-foreground mb-2 leading-tight">
                          {currentPost.title}
                        </h3>

                        {/* Post Body */}
                        <p className="text-sm text-foreground leading-relaxed">
                          {currentPost.body}
                        </p>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Reply Input - Only show when post is generated */}
                {currentPost && (
                  <>
                    <div className="space-y-2">
                      <label
                        htmlFor="replyInput"
                        className="text-sm font-medium"
                      >
                        Your Reply
                      </label>
                      <Textarea
                        id="replyInput"
                        placeholder={`Type your reply here... (at least ${MIN_VOICE_SAMPLE_CHARS} characters)`}
                        value={replyInput}
                        onChange={(e) => setReplyInput(e.target.value)}
                        rows={4}
                        className="resize-none"
                      />
                      <p className="text-xs text-muted-foreground">
                        Write how you would naturally reply to this post. This
                        helps train the AI to match your style.
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        onClick={handleSaveVoiceExample}
                        disabled={
                          isSavingExample ||
                          !replyInput.trim() ||
                          replyInput.trim().length < MIN_VOICE_SAMPLE_CHARS
                        }
                        className="flex-1"
                      >
                        {isSavingExample ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            Save & Next
                            <ArrowRight className="ml-2 h-4 w-4" />
                          </>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={generateNewPost}
                        disabled={isGeneratingPost}
                      >
                        {isGeneratingPost ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Generating...
                          </>
                        ) : (
                          "Generate New Post"
                        )}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
