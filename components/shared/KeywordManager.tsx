"use client";

import { useState, KeyboardEvent, ClipboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { X, Plus, AlertTriangle } from "lucide-react";

/** Allow only letters, numbers, and spaces (for keywords). */
const SANITIZE_KEYWORD_REGEX = /[^a-zA-Z0-9 ]/g;

function sanitizeKeyword(value: string): string {
  return value.replace(SANITIZE_KEYWORD_REGEX, "");
}

interface KeywordManagerProps {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  maxKeywords?: number;
  minKeywords?: number;
  disabled?: boolean;
  placeholder?: string;
  label?: string;
  showCounter?: boolean;
  hideList?: boolean;
}

export function KeywordManager({
  keywords = [],
  onChange,
  maxKeywords = 10,
  minKeywords = 1,
  disabled = false,
  placeholder = "Enter a keyword",
  label = "Keywords",
  showCounter = true,
  hideList = false,
}: KeywordManagerProps) {
  const [currentKeyword, setCurrentKeyword] = useState("");

  const addKeyword = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (keywords.length >= maxKeywords) {
      toast.error(`Maximum ${maxKeywords} keywords allowed`);
      return;
    }
    const normalized = trimmed.toLowerCase();
    if (keywords.some((k) => k.toLowerCase() === normalized)) {
      toast.error("This keyword already exists");
      return;
    }
    if (trimmed.length < 2) {
      toast.error("Keyword must be at least 2 characters");
      return;
    }
    onChange([...keywords, trimmed]);
    setCurrentKeyword("");
  };

  /** Split by comma, sanitize, and add all valid keywords in one go (for paste / Enter with commas). */
  const addKeywordsFromString = (raw: string) => {
    const chunks = raw
      .split(",")
      .map((s) => s.replace(SANITIZE_KEYWORD_REGEX, "").trim())
      .filter((s) => s.length >= 2);
    if (chunks.length === 0) {
      setCurrentKeyword("");
      return;
    }
    let next = [...keywords];
    let added = 0;
    for (const chunk of chunks) {
      if (next.length >= maxKeywords) {
        toast.error(`Maximum ${maxKeywords} keywords reached. Added ${added}.`);
        break;
      }
      const normalized = chunk.toLowerCase();
      if (next.some((k) => k.toLowerCase() === normalized)) continue;
      next.push(chunk);
      added++;
    }
    onChange(next);
    setCurrentKeyword("");
  };

  const removeKeyword = (keywordToRemove: string) => {
    onChange(keywords.filter((k) => k !== keywordToRemove));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === ",") {
      e.preventDefault();
      addKeyword(currentKeyword);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (currentKeyword.includes(",")) {
        addKeywordsFromString(currentKeyword);
      } else {
        addKeyword(currentKeyword);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCurrentKeyword(sanitizeKeyword(e.target.value));
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",")) {
      e.preventDefault();
      addKeywordsFromString(pasted);
    }
  };

  const isAtMaxLimit = keywords.length >= maxKeywords;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="keywordInput">{label}</Label>
        {showCounter && (
          <span className="text-sm text-muted-foreground">
            {keywords.length}/{maxKeywords}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          id="keywordInput"
          placeholder={placeholder}
          value={currentKeyword}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled || isAtMaxLimit}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => addKeyword(currentKeyword)}
          disabled={disabled || isAtMaxLimit || !currentKeyword.trim()}
        >
          <Plus className="h-4 w-4 mr-1" />
          Add
        </Button>
      </div>
      {isAtMaxLimit && null}
      {!hideList && keywords.length > 0 && (
        <div className="flex flex-col gap-2 mt-2">
          <div className="flex flex-wrap gap-2">
            {keywords.map((keyword) => (
              <Badge
                key={keyword}
                variant="secondary"
                className="flex items-center gap-1 px-2 py-1"
              >
                <span>{keyword}</span>
                <button
                  type="button"
                  onClick={() => removeKeyword(keyword)}
                  className="ml-1 inline-flex rounded-full hover:bg-muted"
                  aria-label={`Remove ${keyword}`}
                  disabled={disabled}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
          {keywords.length > 0 && keywords.length < 3 && (
            <p className="flex items-center gap-2 text-xs sm:text-sm text-amber-500">
              <AlertTriangle className="h-4 w-4" />
              <span>
                You&apos;ll get better results if you add at least 3 keywords.
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
