"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateSettings } from "@/app/actions/settings";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import { KeywordsSection } from "@/components/dashboard/settings/scraper/KeywordsSection";
import { SubredditsSection } from "@/components/dashboard/settings/scraper/SubredditsSection";
import { AdvancedWebsiteSection } from "@/components/dashboard/settings/scraper/AdvancedWebsiteSection";
import { MonitoringSetupWarning } from "@/components/shared/MonitoringSetupWarning";

const scraperSchema = z.object({
  keywords: z.array(z.string()).min(1, "At least one keyword is required"),
  productDescription: z.string().min(10, "Product description must be at least 10 characters"),
});

type ScraperFormData = z.infer<typeof scraperSchema>;

interface ScraperSettingsProps {
  initialKeywords?: string[];
  initialProductDescription?: string;
  initialSubreddits?: string[];
  initialLockedSubreddits?: string[];
  initialWebsiteUrl?: string;
  onSave?: () => void;
  maxKeywords?: number;
  maxSubreddits?: number;
}

export function ScraperSettings({
  initialKeywords = [],
  initialProductDescription = "",
  initialSubreddits = [],
  initialLockedSubreddits = [],
  initialWebsiteUrl = "",
  onSave,
  maxKeywords,
  maxSubreddits,
}: ScraperSettingsProps) {
  const [keywords, setKeywords] = useState<string[]>(initialKeywords);
  const {
    handleSubmit,
    setValue,
    formState: { isSubmitting },
  } = useForm<ScraperFormData>({
    resolver: zodResolver(scraperSchema),
    defaultValues: {
      keywords: initialKeywords,
      productDescription: initialProductDescription,
    },
  });

  const [subreddits, setSubreddits] = useState<string[]>(initialSubreddits);
  const [websiteUrl, setWebsiteUrl] = useState(initialWebsiteUrl || "");
  const [productDescription, setProductDescription] = useState(initialProductDescription || "");
  const [removedSubreddits, setRemovedSubreddits] = useState<string[]>([]);

  // Sync keywords with form state
  const handleKeywordsChange = (newKeywords: string[]) => {
    setKeywords(newKeywords);
    setValue("keywords", newKeywords, { shouldValidate: true });
  };

  // Update keywords when initialKeywords change (e.g., after refetch)
  useEffect(() => {
    setKeywords(initialKeywords);
    setValue("keywords", initialKeywords, { shouldValidate: true });
  }, [initialKeywords, setValue]);

  // Update subreddits when initialSubreddits change
  useEffect(() => {
    setSubreddits(initialSubreddits);
  }, [initialSubreddits]);

  // Update website URL and description when initial values change
  useEffect(() => {
    setWebsiteUrl(initialWebsiteUrl || "");
    setProductDescription(initialProductDescription || "");
    setValue("productDescription", initialProductDescription, { shouldValidate: true });
  }, [initialWebsiteUrl, initialProductDescription, setValue]);

  // Detect if any values have changed from the latest initial props
  const hasKeywordChanges = JSON.stringify(keywords) !== JSON.stringify(initialKeywords);
  const hasSubredditChanges = JSON.stringify(subreddits) !== JSON.stringify(initialSubreddits);
  const hasWebsiteUrlChanges = (websiteUrl || "") !== (initialWebsiteUrl || "");
  const hasProductDescriptionChanges =
    (productDescription || "") !== (initialProductDescription || "");

  const hasRemovedSubredditChanges = removedSubreddits.length > 0;
  const hasChanges =
    hasKeywordChanges ||
    hasSubredditChanges ||
    hasWebsiteUrlChanges ||
    hasProductDescriptionChanges ||
    hasRemovedSubredditChanges;

  const handleWebsiteAnalyzerChange = (data: { websiteUrl: string; description: string }) => {
    setWebsiteUrl(data.websiteUrl);
    setProductDescription(data.description);
    // Sync with form state for validation
    setValue("productDescription", data.description);
  };

  async function onSubmit(data: ScraperFormData) {
    // Allow 0 subreddits - users who completed onboarding can remove all subreddits
    // The validation for minimum requirements is handled during onboarding, not in settings

    if (keywords.length === 0) {
      toast.error("Please add at least one keyword.");
      return;
    }

    const formData = new FormData();
    // Send keywords as JSON array (same format as subreddits)
    formData.append("keywords", JSON.stringify(keywords));
    // Use productDescription from state (synced from WebsiteAnalyzerForm)
    formData.append("productDescription", productDescription || data.productDescription);
    formData.append("subreddits", JSON.stringify(subreddits));
    formData.append("removedSubreddits", JSON.stringify(removedSubreddits));
    formData.append("websiteUrl", websiteUrl);

    const result = await updateSettings(formData);

    if (result.success) {
      setRemovedSubreddits([]);
      toast.success("Scraper settings saved successfully!");
      // Trigger refresh callback if provided
      if (onSave) {
        onSave();
      }
    } else {
      toast.error("error" in result ? result.error : "Failed to save settings");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Scraper settings</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          <MonitoringSetupWarning />

          <KeywordsSection
            keywords={keywords}
            onChange={handleKeywordsChange}
            maxKeywords={maxKeywords}
          />

          <SubredditsSection
            initialSubreddits={initialSubreddits}
            subreddits={subreddits}
            lockedSubreddits={initialLockedSubreddits}
            onChange={(next) => setSubreddits(next)}
            onRemovePermanently={(sub) =>
              setRemovedSubreddits((prev) =>
                prev.includes(sub) ? prev : [...prev, sub],
              )
            }
            maxSubreddits={maxSubreddits}
          />

          <AdvancedWebsiteSection
            initialWebsiteUrl={initialWebsiteUrl}
            initialProductDescription={initialProductDescription}
            onChange={handleWebsiteAnalyzerChange}
          />

          <div className="pt-2">
            <Button type="submit" disabled={isSubmitting || !hasChanges}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save changes
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
