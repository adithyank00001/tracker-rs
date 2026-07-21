"use client";

import { useState, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { analyzeWebsite } from "@/app/actions/analyze-url";
import {
  saveOnboardingAISuggestions,
  saveOnboardingData,
  getOnboardingData,
} from "@/lib/onboarding-storage";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";

const websiteAnalyzerSchema = z.object({
  websiteUrl: z.string().min(1, "Enter your domain (e.g. example.com) or full URL"),
  description: z
    .string()
    .min(10, "Product description must be at least 10 characters"),
});

type WebsiteAnalyzerFormData = z.infer<typeof websiteAnalyzerSchema>;

interface WebsiteAnalyzerFormProps {
  initialWebsiteUrl?: string;
  initialDescription?: string;
  onChange?: (data: { websiteUrl: string; description: string }) => void;
  onAnalyze?: (url: string) => void;
  disabled?: boolean;
}

export function WebsiteAnalyzerForm({
  initialWebsiteUrl = "",
  initialDescription = "",
  onChange,
  onAnalyze,
  disabled = false,
}: WebsiteAnalyzerFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<WebsiteAnalyzerFormData>({
    resolver: zodResolver(websiteAnalyzerSchema),
    defaultValues: {
      websiteUrl: initialWebsiteUrl,
      description: initialDescription,
    },
  });

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState<0 | 1 | 2 | 3>(0);
  const analyzeTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAnalyzeTimers = () => {
    if (analyzeTimersRef.current.length > 0) {
      analyzeTimersRef.current.forEach((id) => clearTimeout(id));
      analyzeTimersRef.current = [];
    }
  };

  // Watch form values to trigger onChange callback
  const websiteUrl = watch("websiteUrl");
  const description = watch("description");

  useEffect(() => {
    if (onChange) {
      onChange({
        websiteUrl: websiteUrl || "",
        description: description || "",
      });
    }
  }, [websiteUrl, description, onChange]);

  const handleAnalyzeWebsite = async () => {
    const currentUrl = websiteUrl?.trim() || "";

    if (!currentUrl) {
      toast.error("Please enter a website URL");
      return;
    }

    if (onAnalyze) {
      onAnalyze(currentUrl);
    }

    setIsAnalyzing(true);
    clearAnalyzeTimers();
    setAnalyzeStage(1);
    // Change button text every 2 seconds: Analyzing → Studying → Writing
    analyzeTimersRef.current.push(
      setTimeout(() => setAnalyzeStage(2), 2000),
    );
    analyzeTimersRef.current.push(
      setTimeout(() => setAnalyzeStage(3), 4000),
    );
    try {
      const result = await analyzeWebsite(currentUrl);

      if (result.usedFallback) {
        const rawError = result.geminiError || result.error || "Unknown error";
        const shortError =
          rawError.length > 200 ? rawError.slice(0, 200) + "..." : rawError;
        toast.error(
          `Gemini AI failed: ${shortError}. Using backup model (OpenRouter).`,
        );
      }

      if (result.success && result.description) {
        const desc = result.description.trim();
        const lower = desc.toLowerCase();
        const looksLikeEmptyApology =
          lower.includes("content provided is insufficient to extract") ||
          lower.includes("cannot extract details about a product") ||
          lower.includes("no product information available") ||
          lower.includes("this content appears to be a css snippet");

        if (looksLikeEmptyApology) {
          toast.error("Try again");
        } else {
          setValue("description", desc);
          toast.success("Description generated!");
          if (result.keywords?.length || result.subreddits?.length) {
            const nextKeywords = result.keywords ?? [];
            const nextSubreddits = result.subreddits ?? [];

            // Save AI suggestions for later steps (existing behavior)
            saveOnboardingAISuggestions({
              keywords: nextKeywords,
              subreddits: nextSubreddits,
            });

            // Also immediately update onboarding_data so Step 2 and 3
            // always see the latest AI-generated keywords/subreddits,
            // but do NOT wipe existing values when Gemini returns empty arrays.
            const existing = getOnboardingData();

            saveOnboardingData({
              websiteUrl: websiteUrl || existing.websiteUrl || "",
              productDescription: desc,
              keywords:
                nextKeywords.length > 0
                  ? nextKeywords
                  : existing.keywords ?? [],
              subreddits:
                nextSubreddits.length > 0
                  ? nextSubreddits
                  : existing.subreddits ?? [],
            });
          }
        }
      } else {
        toast.error(result.error || "Failed to generate description");
      }
    } catch (error) {
      console.error("Error analyzing website:", error);
      toast.error("An unexpected error occurred. Please try again.");
    } finally {
      setIsAnalyzing(false);
      clearAnalyzeTimers();
      setAnalyzeStage(0);
    }
  };

  useEffect(() => {
    return () => {
      clearAnalyzeTimers();
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="websiteUrl">Auto-Fill from Website</Label>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            id="websiteUrl"
            type="text"
            placeholder="yourwebsite.com"
            {...register("websiteUrl")}
            disabled={isAnalyzing || disabled}
          />
          <Button
            type="button"
            onClick={handleAnalyzeWebsite}
            disabled={isAnalyzing || !websiteUrl?.trim() || disabled}
            className="btn-sidebar-gradient w-full sm:w-auto"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                {analyzeStage === 1 &&
                  "Analyzing your website..."}
                {analyzeStage === 2 &&
                  "Studying your product..."}
                {analyzeStage === 3 &&
                  "Writing your description..."}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-1 text-white" />
                Auto-Fill Description
              </>
            )}
          </Button>
        </div>
        {errors.websiteUrl && (
          <p className="text-sm text-destructive">
            {errors.websiteUrl.message}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Paste your website URL and click to automatically generate a product
          description
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Product Description</Label>
        <Textarea
          id="description"
          placeholder="Describe your product or service in detail..."
          rows={8}
          {...register("description")}
          disabled={disabled}
        />
        {errors.description && (
          <p className="text-sm text-destructive">
            {errors.description.message}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          This description helps the AI understand your product when analyzing
          Reddit posts
        </p>
      </div>
    </div>
  );
}

// Export helper function to get form values for validation
export function validateWebsiteAnalyzerForm(data: {
  websiteUrl: string;
  description: string;
}): { isValid: boolean; errors?: z.ZodError } {
  const result = websiteAnalyzerSchema.safeParse(data);
  if (result.success) {
    return { isValid: true };
  }
  return { isValid: false, errors: result.error };
}
