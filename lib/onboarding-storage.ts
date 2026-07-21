/**
 * Utility functions for managing onboarding data in localStorage
 * This allows users to navigate back and forth without losing their data
 * Data is only saved to database when onboarding is fully complete
 */

const STORAGE_KEY = "onboarding_data";
const AI_SUGGESTIONS_KEY = "onboarding_ai_suggestions";

export interface OnboardingData {
  websiteUrl?: string;
  productDescription?: string;
  keywords?: string[];
  subreddits?: string[];
}

/**
 * Get onboarding data from localStorage
 */
export function getOnboardingData(): OnboardingData {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) {
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading onboarding data from localStorage:", error);
  }

  return {};
}

/**
 * Save onboarding data to localStorage
 */
export function saveOnboardingData(data: Partial<OnboardingData>): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    const existing = getOnboardingData();
    const updated = { ...existing, ...data };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (error) {
    console.error("Error saving onboarding data to localStorage:", error);
  }
}

/**
 * Clear onboarding data from localStorage
 */
export function clearOnboardingData(): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Error clearing onboarding data from localStorage:", error);
  }
}

/**
 * Get all onboarding data (for final save)
 */
export function getAllOnboardingData(): OnboardingData {
  return getOnboardingData();
}

export interface OnboardingAISuggestions {
  keywords?: string[];
  subreddits?: string[];
}

/**
 * Get AI-generated keywords/subreddits from localStorage (temporary; cleared after Step 3).
 */
export function getOnboardingAISuggestions(): OnboardingAISuggestions {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const data = localStorage.getItem(AI_SUGGESTIONS_KEY);
    if (data) {
      const parsed = JSON.parse(data) as OnboardingAISuggestions;
      return {
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
        subreddits: Array.isArray(parsed.subreddits) ? parsed.subreddits : [],
      };
    }
  } catch (error) {
    console.error("Error reading onboarding AI suggestions from localStorage:", error);
  }
  return {};
}

/**
 * Save AI-generated keywords and subreddits to localStorage (used after Step 1 generate).
 */
export function saveOnboardingAISuggestions(data: {
  keywords?: string[];
  subreddits?: string[];
}): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    localStorage.setItem(
      AI_SUGGESTIONS_KEY,
      JSON.stringify({
        keywords: data.keywords ?? [],
        subreddits: data.subreddits ?? [],
      }),
    );
  } catch (error) {
    console.error(
      "Error saving onboarding AI suggestions to localStorage:",
      error,
    );
  }
}

/**
 * Clear AI suggestions from localStorage (called on Step 3 mount after pre-fill).
 */
export function clearOnboardingAISuggestions(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    localStorage.removeItem(AI_SUGGESTIONS_KEY);
  } catch (error) {
    console.error("Error clearing onboarding AI suggestions from localStorage:", error);
  }
}
