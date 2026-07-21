"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { ScraperSettings } from "@/components/dashboard/settings/ScraperSettings";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Search } from "lucide-react";

interface SettingsData {
  projectSettings: {
    keywords?: string[];
    product_description_raw?: string;
    website_url?: string;
    reply_mode?: "custom" | "voice";
    custom_instructions?: string;
    voice_examples?: string[];
    slack_webhook_url?: string;
    discord_webhook_url?: string;
    email_notifications_enabled?: boolean;
    slack_notifications_enabled?: boolean;
    discord_notifications_enabled?: boolean;
  } | null;
  activeSubreddits: string[];
  lockedSubreddits: string[];
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [keywordsLimit, setKeywordsLimit] = useState<number | null>(null);
  const [subredditsLimit, setSubredditsLimit] = useState<number | null>(null);
  const supabase = createClient();

  async function fetchSettings() {
    try {
      setLoading(true);
      // Get real user from Supabase auth
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        setError("Unauthorized. Please log in.");
        setLoading(false);
        return;
      }

      const userId = user.id;

      // Fetch plan-based limits for this user
      let limitsKeywords: number | null = null;
      let limitsSubreddits: number | null = null;
      try {
        const res = await fetch("/api/limits");
        if (res.ok) {
          const data = await res.json();
          if (typeof data.keywordsLimit === "number") {
            limitsKeywords = data.keywordsLimit;
          }
          if (typeof data.subredditsLimit === "number") {
            limitsSubreddits = data.subredditsLimit;
          }
        }
      } catch (e) {
        console.error("Error fetching limits:", e);
      }

      // Fetch project settings (notification settings now in project_settings)
      const [settingsResult] = await Promise.all([
        supabase
          .from("project_settings")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

      // Get all user's alerts (active and inactive) for Active vs Locked subreddit sections
      // Only include non-hidden alerts (is_hidden = false or null for backward compatibility)
      const { data: alertsResult } = await supabase
        .from("alerts")
        .select("subreddit, is_active, is_hidden")
        .eq("user_id", userId)
        .or("is_hidden.eq.false,is_hidden.is.null");

      if (settingsResult.error) {
        console.error("Error fetching project_settings:", settingsResult.error);
      }

      if (limitsKeywords !== null) {
        setKeywordsLimit(limitsKeywords);
      }
      if (limitsSubreddits !== null) {
        setSubredditsLimit(limitsSubreddits);
      }

      const alerts = alertsResult || [];
      const maxSubs = limitsSubreddits ?? 5;
      const activeAlerts = alerts.filter(
        (a) => a.is_active !== false && a.is_hidden !== true,
      );
      const inactiveAlerts = alerts.filter(
        (a) => a.is_active === false && a.is_hidden !== true,
      );
      // Soft limit: only first N are "active" in UI; rest go to locked
      const activeSubreddits = activeAlerts
        .slice(0, maxSubs)
        .map((a) => a.subreddit);
      const lockedSubreddits = [
        ...activeAlerts.slice(maxSubs).map((a) => a.subreddit),
        ...inactiveAlerts.map((a) => a.subreddit),
      ];

      setSettings({
        projectSettings: settingsResult.data || null,
        activeSubreddits,
        lockedSubreddits,
      });
    } catch (err) {
      console.error("Error fetching settings:", err);
      setError("Failed to load settings. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchSettings();
  }, [supabase]);

  if (loading) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="border-b p-4">
          <div className="flex items-center gap-2">
            <Search className="h-6 w-6" />
            <div>
              <h1 className="text-2xl font-bold">Scraper Settings</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Manage keywords, product description, and subreddits to monitor
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            <Card>
              <CardContent className="p-6 space-y-4">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-96" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-10 w-32" />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="border-b p-4">
          <div className="flex items-center gap-2">
            <Search className="h-6 w-6" />
            <div>
              <h1 className="text-2xl font-bold">Scraper Settings</h1>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="max-w-4xl mx-auto">
            <Card>
              <CardContent className="p-6">
                <p className="text-destructive">{error}</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="border-b p-4">
        <div className="flex items-center gap-2">
          <Search className="h-6 w-6" />
          <div>
            <h1 className="text-2xl font-bold">Scraper Settings</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage keywords, product description, and subreddits to monitor
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <ScraperSettings
            initialKeywords={settings?.projectSettings?.keywords || []}
            initialProductDescription={
              settings?.projectSettings?.product_description_raw || ""
            }
            initialSubreddits={settings?.activeSubreddits || []}
            initialLockedSubreddits={settings?.lockedSubreddits || []}
            initialWebsiteUrl={settings?.projectSettings?.website_url || ""}
            maxKeywords={keywordsLimit ?? undefined}
            maxSubreddits={subredditsLimit ?? undefined}
            onSave={() => {
              // Refetch settings after save
              fetchSettings();
            }}
          />
        </div>
      </div>
    </div>
  );
}
