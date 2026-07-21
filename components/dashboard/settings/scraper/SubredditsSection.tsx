"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { validateSubreddit } from "@/app/actions/validate-subreddit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface SubredditsSectionProps {
  initialSubreddits: string[];
  subreddits: string[];
  lockedSubreddits?: string[];
  onChange: (subreddits: string[]) => void;
  maxSubreddits?: number;
  onRemovePermanently?: (subreddit: string) => void;
}

type ListId = "active" | "locked";

/** Subreddit input: allow only letters, numbers, underscore. */
const sanitizeSubredditInput = (value: string) =>
  value.replace(/[^a-zA-Z0-9_]/g, "");

function normalizeSubreddit(value: string): string {
  let clean = value.trim().toLowerCase();
  if (clean.startsWith("r/")) clean = clean.slice(2);
  return clean.replace(/[^a-zA-Z0-9_]/g, "");
}

function ActiveSubredditItem({
  sortableId,
  subreddit,
  onRemove,
}: {
  sortableId: string;
  subreddit: string;
  onRemove: (subreddit: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: sortableId,
      data: { list: "active" as ListId, subreddit },
    });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    cursor: "grab",
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <Badge
        variant="secondary"
        className="flex items-center gap-1 px-2 py-1"
      >
        <span className="mr-1 cursor-grab">⋮⋮</span>
        <span>r/{subreddit}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(subreddit);
          }}
          className="ml-1 inline-flex rounded-full hover:bg-muted"
          aria-label={`Remove r/${subreddit}`}
        >
          <X className="h-3 w-3" />
        </button>
      </Badge>
    </div>
  );
}

function LockedSubredditItem({
  sortableId,
  subreddit,
  onRemove,
}: {
  sortableId: string;
  subreddit: string;
  onRemove?: (subreddit: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: sortableId,
      data: { list: "locked" as ListId, subreddit },
    });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    cursor: "grab",
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <Badge
        variant="outline"
        className="opacity-60 flex items-center gap-1 px-2 py-1"
      >
        <span className="mr-1 cursor-grab">⋮⋮</span>
        <span>r/{subreddit}</span>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(subreddit);
            }}
            className="ml-1 inline-flex rounded-full hover:bg-muted"
            aria-label={`Remove r/${subreddit}`}
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </Badge>
    </div>
  );
}

export function SubredditsSection({
  initialSubreddits,
  subreddits,
  lockedSubreddits = [],
  onChange,
  maxSubreddits,
  onRemovePermanently,
}: SubredditsSectionProps) {
  const [activeSubreddits, setActiveSubreddits] = useState<string[]>(() =>
    Array.from(new Set(subreddits)),
  );
  const [localLockedSubreddits, setLocalLockedSubreddits] = useState<string[]>(
    () => Array.from(new Set(lockedSubreddits)),
  );
  const [activeDrag, setActiveDrag] = useState<{
    list: ListId;
    subreddit: string;
  } | null>(null);

  const [currentSubreddit, setCurrentSubreddit] = useState("");
  const [checkingSubreddit, setCheckingSubreddit] = useState<string | null>(
    null,
  );

  const limit = maxSubreddits ?? 5;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
  );

  const { setNodeRef: setActiveDropZoneRef, isOver: isOverActive } =
    useDroppable({
      id: "active-drop-zone",
    });

  // If the latest initialSubreddits change (refetch), clear input + checking state
  useEffect(() => {
    setCurrentSubreddit("");
    setCheckingSubreddit(null);
  }, [initialSubreddits]);

  // Sync local lists when props change (dedupe to avoid duplicate React keys)
  useEffect(() => {
    setActiveSubreddits((prev) => {
      const next = Array.from(new Set(subreddits));
      return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
    });
  }, [subreddits]);

  useEffect(() => {
    setLocalLockedSubreddits((prev) => {
      const next = Array.from(new Set(lockedSubreddits));
      return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
    });
  }, [lockedSubreddits]);

  const addSubreddit = async (value: string) => {
    const clean = normalizeSubreddit(value);
    if (!clean) return;

    if (activeSubreddits.length >= limit) {
      toast.error(`Maximum ${limit} subreddits allowed.`);
      return;
    }

    if (
      activeSubreddits.includes(clean) ||
      localLockedSubreddits.includes(clean)
    ) {
      toast.error(`r/${clean} is already added.`);
      setCurrentSubreddit("");
      return;
    }

    setCheckingSubreddit(clean);
    try {
      const result = await validateSubreddit(clean);
      if (result.valid) {
        const next = [...activeSubreddits, clean];
        setActiveSubreddits(next);
        onChange(next);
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
    const chunks = raw
      .split(",")
      .map((s) => normalizeSubreddit(s))
      .filter(Boolean);
    if (chunks.length === 0) {
      setCurrentSubreddit("");
      return;
    }

    const toAdd = chunks
      .filter(
        (c) =>
          !activeSubreddits.includes(c) &&
          !localLockedSubreddits.includes(c),
      )
      .slice(0, limit - activeSubreddits.length);
    if (toAdd.length === 0) {
      toast.error("One or more of these subreddits are already added.");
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
      const next = [...activeSubreddits];
      for (const v of valid) {
        if (!next.includes(v) && next.length < limit) next.push(v);
      }
      setActiveSubreddits(next);
      onChange(next);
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
          : `Couldn't add: r/${invalid.join(", r/")} (not found or not accessible).`,
      );
    }
  };

  const removeSubreddit = (value: string) => {
    const next = activeSubreddits.filter((s) => s !== value);
    setActiveSubreddits(next);
    onChange(next);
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

  const handleSubredditPaste = async (
    e: React.ClipboardEvent<HTMLInputElement>,
  ) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes(",")) {
      e.preventDefault();
      await addSubredditsFromString(pasted);
    }
  };

  const isAtMaxLimit = activeSubreddits.length >= limit;

  const handleRemoveActivePermanently = (value: string) => {
    const next = activeSubreddits.filter((s) => s !== value);
    setActiveSubreddits(next);
    onChange(next);
    // Notify parent so backend can mark this subreddit as hidden
    onRemovePermanently?.(value);
  };

  const handleRemoveLockedPermanently = (value: string) => {
    setLocalLockedSubreddits((prev) => prev.filter((s) => s !== value));
    onRemovePermanently?.(value);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { list: ListId; subreddit: string }
      | undefined;
    if (!data) return;
    setActiveDrag({ list: data.list, subreddit: data.subreddit });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    const activeData = active.data.current as
      | { list: ListId; subreddit: string }
      | undefined;
    const activeSubredditName = activeData?.subreddit;

    const isFromLocked = activeId.startsWith("locked:");

    const indexFromSortableId = (id: string, list: string[]) =>
      list.findIndex((s, i) =>
        id.startsWith("locked:")
          ? `locked:${s}-${i}` === id
          : `${s}-${i}` === id,
      );

    // 1) Reorder within Active
    if (
      !isFromLocked &&
      activeSubredditName != null &&
      activeId !== overId &&
      overId !== "active-drop-zone"
    ) {
      const oldIndex = indexFromSortableId(activeId, activeSubreddits);
      const newIndex = indexFromSortableId(overId, activeSubreddits);
      if (oldIndex === -1 || newIndex === -1) return;

      const newActive = arrayMove(activeSubreddits, oldIndex, newIndex);
      setActiveSubreddits(newActive);
      onChange(newActive);
      return;
    }

    // 2) Drag from Locked -> Active (swap behavior)
    if (
      isFromLocked &&
      activeSubredditName != null &&
      (indexFromSortableId(overId, activeSubreddits) >= 0 ||
        overId === "active-drop-zone")
    ) {
      const subreddit = activeSubredditName;
      if (!localLockedSubreddits.includes(subreddit)) return;

      const newLocked = localLockedSubreddits.filter((s) => s !== subreddit);

      let insertIndex = activeSubreddits.length;
      if (overId !== "active-drop-zone") {
        const idx = indexFromSortableId(overId, activeSubreddits);
        if (idx >= 0) insertIndex = idx;
      }

      const newActive = [...activeSubreddits];
      newActive.splice(insertIndex, 0, subreddit);

      if (newActive.length > limit) {
        const demoted = newActive.pop()!;
        newLocked.push(demoted);
      }

      setActiveSubreddits(newActive);
      setLocalLockedSubreddits(newLocked);
      onChange(newActive);
      return;
    }
  };

  const handleDragCancel = () => {
    setActiveDrag(null);
  };

  return (
    <div className="space-y-4">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="subredditInput"
              className="flex items-center gap-2"
            >
              Active subreddits{" "}
              <span className="text-xs text-muted-foreground">(optional)</span>
            </Label>
            <span className="text-sm text-muted-foreground">
              {activeSubreddits.length}/{limit}
            </span>
          </div>

          <div className="flex gap-2">
            <Input
              id="subredditInput"
              placeholder="saas or r/saas (Enter to add)"
              value={currentSubreddit}
              onChange={(e) =>
                setCurrentSubreddit(sanitizeSubredditInput(e.target.value))
              }
              onKeyDown={handleSubredditKeyDown}
              onPaste={handleSubredditPaste}
              disabled={isAtMaxLimit || !!checkingSubreddit}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => addSubreddit(currentSubreddit)}
              disabled={
                isAtMaxLimit ||
                !currentSubreddit.trim() ||
                !!checkingSubreddit
              }
              aria-label="Add subreddit"
              title="Add"
            >
              {checkingSubreddit ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </Button>
          </div>

          {activeSubreddits.length > 0 && (
            <div
              ref={setActiveDropZoneRef}
              className={`flex flex-wrap gap-2 pt-1 rounded-md border border-dashed ${
                isOverActive ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <SortableContext
                items={activeSubreddits.map((s, i) => `${s}-${i}`)}
                strategy={verticalListSortingStrategy}
              >
                {activeSubreddits.map((subreddit, index) => (
                  <ActiveSubredditItem
                    key={`active-${index}-${subreddit}`}
                    sortableId={`${subreddit}-${index}`}
                    subreddit={subreddit}
                    onRemove={handleRemoveActivePermanently}
                  />
                ))}
              </SortableContext>
            </div>
          )}
        </div>

        {localLockedSubreddits.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-muted-foreground">
                Locked subreddits
              </h3>
              <span className="text-xs font-semibold text-amber-500">
                Drag up to activate
              </span>
            </div>

            <SortableContext
              items={localLockedSubreddits.map(
                (subreddit, i) => `locked:${subreddit}-${i}`,
              )}
            >
              <div className="flex flex-wrap gap-2">
                {localLockedSubreddits.map((subreddit, index) => (
                  <LockedSubredditItem
                    key={`locked-${index}-${subreddit}`}
                    sortableId={`locked:${subreddit}-${index}`}
                    subreddit={subreddit}
                    onRemove={handleRemoveLockedPermanently}
                  />
                ))}
              </div>
            </SortableContext>

            <p className="text-xs text-muted-foreground">
              These subreddits are saved but inactive on your current plan.
              Drag one into the active list to swap it in.
            </p>
          </div>
        )}

        <DragOverlay>
          {activeDrag ? (
            activeDrag.list === "active" ? (
              <Badge
                variant="secondary"
                className="flex items-center gap-1 px-2 py-1"
              >
                <span className="mr-1 cursor-grab">⋮⋮</span>
                <span>r/{activeDrag.subreddit}</span>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="opacity-60 flex items-center gap-1 px-2 py-1"
              >
                <span className="mr-1 cursor-grab">⋮⋮</span>
                <span>r/{activeDrag.subreddit}</span>
              </Badge>
            )
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
