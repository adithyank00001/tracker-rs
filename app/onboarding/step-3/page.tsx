"use client";

import { useEffect, useState, KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MonitoringSetupWarning } from "@/components/shared/MonitoringSetupWarning";
import { Loader2, ArrowLeft, ArrowRight, X, Plus } from "lucide-react";
import {
  getOnboardingData,
  getOnboardingAISuggestions,
  clearOnboardingAISuggestions,
  saveOnboardingData,
  getAllOnboardingData,
  clearOnboardingData,
} from "@/lib/onboarding-storage";
import { saveCompleteOnboarding } from "@/app/actions/onboarding";
import { validateSubreddit } from "@/app/actions/validate-subreddit";
import { toast } from "sonner";
import { createClient } from "@/utils/supabase/client";

export default function OnboardingStep3Page() {
  const router = useRouter();
  const [subreddits, setSubreddits] = useState<string[]>([]);
  const [currentSubreddit, setCurrentSubreddit] = useState("");
  const [isAutoFilled, setIsAutoFilled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [checkingSubreddit, setCheckingSubreddit] = useState<string | null>(
    null,
  );
  const [maxSubreddits, setMaxSubreddits] = useState<number>(5);
  const [limitsLoaded, setLimitsLoaded] = useState(false);
  const [suggestionsApplied, setSuggestionsApplied] = useState(false);

  // Subreddit sanitization for AI suggestions (strip r/, allow only [a-zA-Z0-9_], lowercase)
  const normalizeSubredditForAI = (value: string): string => {
    let clean = value.trim().toLowerCase();
    if (clean.startsWith("r/")) clean = clean.slice(2);
    return clean.replace(/[^a-zA-Z0-9_]/g, "").trim();
  };

  // Fetch plan-based subreddit limit, then mark ready (even on failure → keep default 5)
  useEffect(() => {
    async function fetchLimits() {
      try {
        const res = await fetch("/api/limits");
        if (res.ok) {
          const data = await res.json();
          if (typeof data.subredditsLimit === "number") {
            setMaxSubreddits(data.subredditsLimit);
          }
        }
      } catch (error) {
        console.error("Error fetching limits for onboarding step 3:", error);
      } finally {
        setLimitsLoaded(true);
      }
    }
    fetchLimits();
  }, []);

  // Apply AI/stored subreddits once after limits are known, then clear AI key
  useEffect(() => {
    if (!limitsLoaded || suggestionsApplied) return;

    const ai = getOnboardingAISuggestions();
    const stored = getOnboardingData();
    if (ai?.subreddits?.length) {
      const sanitized = ai.subreddits
        .map(normalizeSubredditForAI)
        .filter(Boolean)
        .slice(0, maxSubreddits);
      setSubreddits(sanitized);
      saveOnboardingData({ subreddits: sanitized });
      clearOnboardingAISuggestions();
      setIsAutoFilled(true);
    } else if (stored.subreddits && Array.isArray(stored.subreddits)) {
      setSubreddits(stored.subreddits.slice(0, maxSubreddits));
    }
    setSuggestionsApplied(true);
  }, [limitsLoaded, maxSubreddits, suggestionsApplied]);

  // Verify user authentication and step 2 completion
  useEffect(() => {
    async function verifyStep() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.push("/login?redirectTo=/onboarding/step-3");
          return;
        }

        const { data: settings } = await supabase
          .from("project_settings")
          .select("website_url, keywords")
          .eq("user_id", user.id)
          .maybeSingle();

        // Check if user has active subreddits in alerts table
        const { data: alerts } = await supabase
          .from("alerts")
          .select("id")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .limit(1);

        const hasSubreddits = alerts && alerts.length > 0;

        // Check if step 4 (Reply Intelligence) is complete
        const { data: replySettings } = await supabase
          .from("project_settings")
          .select("reply_mode")
          .eq("user_id", user.id)
          .maybeSingle();

        // Only redirect to dashboard if onboarding is fully complete (including step 4)
        // If step 4 is not complete (reply_mode is null), allow user to stay on step 3
        // This allows users to go back from step 4 to step 3 to edit their subreddits
        if (
          settings?.website_url &&
          settings.keywords &&
          settings.keywords.length > 0 &&
          hasSubreddits &&
          replySettings?.reply_mode
        ) {
          router.push("/dashboard");
          return;
        }

        // Check localStorage or database for step 1 and step 2 data
        const stored = getOnboardingData();
        const hasWebsiteUrl = stored.websiteUrl || settings?.website_url;
        const hasKeywords =
          (stored.keywords && stored.keywords.length > 0) ||
          (settings?.keywords && settings.keywords.length > 0);

        // If no website_url, redirect to step 1
        if (!hasWebsiteUrl) {
          router.push("/onboarding/step-1");
          return;
        }

        // If no keywords, redirect to step 2
        if (!hasKeywords) {
          router.push("/onboarding/step-2");
          return;
        }

        // Allow access to step 3 (user has completed step 1 and 2, but not step 3 yet)
        setIsChecking(false);
      } catch (error) {
        console.error("Error verifying step:", error);
        setIsChecking(false);
      }
    }

    verifyStep();
  }, [router]);

  /** Subreddit input: allow only letters, numbers, underscore. */
  const sanitizeSubredditInput = (value: string) =>
    value.replace(/[^a-zA-Z0-9_]/g, "");

  const normalizeSubreddit = (value: string): string => {
    let clean = value.trim().toLowerCase();
    if (clean.startsWith("r/")) clean = clean.slice(2);
    return clean.replace(/[^a-zA-Z0-9_]/g, "");
  };

  const addSubreddit = async (value: string) => {
    setIsAutoFilled(false);
    const clean = normalizeSubreddit(value);
    if (!clean) return;
    if (subreddits.length >= maxSubreddits) {
      toast.error(`Maximum ${maxSubreddits} subreddits allowed.`);
      return;
    }
    if (subreddits.includes(clean)) {
      setCurrentSubreddit("");
      return;
    }
    setCheckingSubreddit(clean);
    try {
      const result = await validateSubreddit(clean);
      if (result.valid) {
        const newSubreddits = [...subreddits, clean];
        setSubreddits(newSubreddits);
        saveOnboardingData({ subreddits: newSubreddits });
        toast.success(`r/${clean} added`);
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not verify subreddit. Please try again.");
    } finally {
      setCheckingSubreddit(null);
      setCurrentSubreddit("");
    }
  };

  /** Split by comma, normalize each, validate each, add only valid (for paste / Enter with commas). */
  const addSubredditsFromString = async (raw: string) => {
    setIsAutoFilled(false);
    const chunks = raw
      .split(",")
      .map((s) => normalizeSubreddit(s))
      .filter(Boolean);
    if (chunks.length === 0) {
      setCurrentSubreddit("");
      return;
    }
    const toAdd = chunks
      .filter((c) => !subreddits.includes(c))
      .slice(0, maxSubreddits - subreddits.length);
    if (toAdd.length === 0) {
      setCurrentSubreddit("");
      return;
    }
    setCheckingSubreddit(toAdd.length === 1 ? toAdd[0] : "multiple");
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const clean of toAdd) {
      const result = await validateSubreddit(clean);
      if (result.valid) valid.push(clean);
      else invalid.push(clean);
    }
    setCheckingSubreddit(null);
    setCurrentSubreddit("");
    if (valid.length > 0) {
      const newSubreddits = [...subreddits];
      for (const v of valid) {
        if (
          !newSubreddits.includes(v) &&
          newSubreddits.length < maxSubreddits
        )
          newSubreddits.push(v);
      }
      setSubreddits(newSubreddits);
      saveOnboardingData({ subreddits: newSubreddits });
      toast.success(
        valid.length === 1
          ? `r/${valid[0]} added`
          : `${valid.length} subreddits added`,
      );
    }
    if (invalid.length > 0) {
      toast.error(
        invalid.length === 1
          ? `r/${invalid[0]} doesn't exist or isn't accessible.`
          : `Couldn't add: r/${invalid.join(
              ", r/",
            )} (not found or not accessible).`,
      );
    }
  };

  const removeSubreddit = (value: string) => {
    setIsAutoFilled(false);
    const newSubreddits = subreddits.filter((s) => s !== value);
    setSubreddits(newSubreddits);
    saveOnboardingData({ subreddits: newSubreddits });
  };

  const handleSubredditKeyDown = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === ",") {
      e.preventDefault();
      await addSubreddit(currentSubreddit);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (currentSubreddit.includes(",")) {
        await addSubredditsFromString(currentSubreddit);
      } else {
        await addSubreddit(currentSubreddit);
      }
    }
  };

  const handleSubredditChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCurrentSubreddit(sanitizeSubredditInput(e.target.value));
  };

  const handleSubredditPaste = async (
    e: React.ClipboardEvent<HTMLInputElement>,
  ) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",")) {
      e.preventDefault();
      await addSubredditsFromString(pasted);
    }
  };

  const handleComplete = async () => {
    // Validate subreddits
    if (subreddits.length === 0) {
      toast.error("Please add at least one subreddit");
      return;
    }

    // Get all data from localStorage
    const data = getAllOnboardingData();

    // Validate that we have all required data
    if (
      !data.websiteUrl ||
      !data.productDescription ||
      !data.keywords ||
      data.keywords.length === 0
    ) {
      toast.error("Please complete all previous steps");
      router.push("/onboarding/step-1");
      return;
    }

    // Save to database
    setIsSaving(true);
    try {
      const result = await saveCompleteOnboarding(
        data.websiteUrl,
        data.productDescription,
        data.keywords,
        subreddits,
      );

      if (result.success) {
        // Clear localStorage
        clearOnboardingData();

        toast.success("Step 3 completed! Moving to step 4...");

        // Use hard redirect with window.location to force a full page reload
        // This ensures the database update is committed and visible before layout check
        // Wait longer to ensure database transaction is fully committed and visible
        setTimeout(() => {
          window.location.href = "/onboarding/step-4";
        }, 1000);
      } else {
        toast.error(
          result.error || "Failed to save onboarding data. Please try again.",
        );
        setIsSaving(false);
      }
    } catch (error) {
      console.error("Error completing onboarding:", error);
      toast.error("An unexpected error occurred. Please try again.");
      setIsSaving(false);
    }
  };

  // Show loading state while checking
  if (isChecking) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  // Check if form is valid (at least 1 subreddit required)
  const isFormValid = subreddits.length >= 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl md:text-2xl text-primary">
          Choose your subreddits
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {isAutoFilled && (
          <p className="text-sm text-green-600">
            We found the best subreddits for you
          </p>
        )}
        <MonitoringSetupWarning />
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="subredditInput">Subreddits</Label>
            <span className="text-sm text-muted-foreground">
              {subreddits.length}/{maxSubreddits}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              id="subredditInput"
              placeholder="saas or r/saas"
              value={currentSubreddit}
              onChange={handleSubredditChange}
              onKeyDown={handleSubredditKeyDown}
              onPaste={handleSubredditPaste}
              disabled={subreddits.length >= maxSubreddits || !!checkingSubreddit}
              className="min-w-0"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => addSubreddit(currentSubreddit)}
              disabled={
                subreddits.length >= maxSubreddits ||
                !currentSubreddit.trim() ||
                !!checkingSubreddit
              }
              className="shrink-0 touch-manipulation"
            >
              {checkingSubreddit ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  {checkingSubreddit === "multiple"
                    ? "Checking..."
                    : `Checking r/${checkingSubreddit}...`}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-1" />
                  Add
                </>
              )}
            </Button>
          </div>
          {checkingSubreddit && (
            <p className="text-sm text-muted-foreground">
              Verifying subreddit exists and is accessible via RSS...
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Add up to {maxSubreddits} subreddits to monitor (without the r/
            prefix is fine).
          </p>
          {subreddits.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {subreddits.map((subreddit) => (
                <Badge
                  key={subreddit}
                  variant="secondary"
                  className="flex items-center gap-1 px-2 py-1"
                >
                  <span>r/{subreddit}</span>
                  <button
                    type="button"
                    onClick={() => removeSubreddit(subreddit)}
                    className="ml-1 inline-flex rounded-full hover:bg-muted"
                    aria-label={`Remove r/${subreddit}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push("/onboarding/step-2")}
            size="lg"
            disabled={isSaving}
            className="w-full sm:w-auto touch-manipulation"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
          <Button
            onClick={handleComplete}
            disabled={!isFormValid || isSaving}
            size="lg"
            className="btn-sidebar-gradient w-full sm:w-auto touch-manipulation"
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                Next
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
