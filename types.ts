import type { LucideIcon } from "lucide-react";

export interface CardData {
  title: string;
  icon: LucideIcon;
  features: { text: string }[];
  blobColor: string;
  blobPositionClass: string;
}

export interface RedditPost {
  id: string;
  title: string;
  selftext: string;
  url: string;
  author: string;
  subreddit: string;
  created_utc: number;
}

export interface Post {
  id: string;
  reddit_post_id: string;
  alert_id: string;
  title: string;
  body: string;
  url: string;
  author: string;
  subreddit: string;
  created_utc: number;
  status: string;
  created_at?: string;
  opportunity_score?: number | null;
  primary_intent?: string | null;
  intent_tags?: string[] | null;
  suggested_angle?: string | null;
  ai_reply?: string | null; // Field name used by Worker 2
  ai_analysis?: string | null;
  ai_confidence?: number | null;
  poster_type?: "seeker" | "partner_builder" | "competitor" | null;
  is_seen?: boolean; // Computed field from user_lead_interactions
  is_saved?: boolean; // Computed field from user_lead_interactions
  is_power_search?: boolean;
  is_seo_opportunity?: boolean;
}
