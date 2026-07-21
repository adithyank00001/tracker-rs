"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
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

import { KeywordManager } from "@/components/shared/KeywordManager";
import { Badge } from "@/components/ui/badge";

interface KeywordsSectionProps {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  maxKeywords?: number;
}

type ListId = "active" | "locked";

interface KeywordItemProps {
  keyword: string;
  onRemove?: (keyword: string) => void;
}

function ActiveKeywordItem({ keyword, onRemove }: KeywordItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: keyword,
      data: { list: "active" as ListId, keyword },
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
        <span>{keyword}</span>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(keyword);
            }}
            className="ml-1 inline-flex rounded-full hover:bg-muted"
            aria-label={`Remove keyword ${keyword}`}
          >
            <span className="text-xs leading-none">×</span>
          </button>
        )}
      </Badge>
    </div>
  );
}

function LockedKeywordItem({ keyword, onRemove }: KeywordItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: `locked:${keyword}`,
      data: { list: "locked" as ListId, keyword },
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
        className="opacity-60 px-2 py-1"
      >
        <span className="mr-1 cursor-grab">⋮⋮</span>
        <span>{keyword}</span>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(keyword);
            }}
            className="ml-1 inline-flex rounded-full hover:bg-muted"
            aria-label={`Remove keyword ${keyword}`}
          >
            <span className="text-xs leading-none">×</span>
          </button>
        )}
      </Badge>
    </div>
  );
}

export function KeywordsSection({
  keywords,
  onChange,
  maxKeywords,
}: KeywordsSectionProps) {
  const limit = maxKeywords ?? 5;

  const [activeDrag, setActiveDrag] = useState<{
    list: ListId;
    keyword: string;
  } | null>(null);

  const activeKeywords = useMemo(
    () => keywords.slice(0, limit),
    [keywords, limit],
  );
  const lockedKeywords = useMemo(
    () => keywords.slice(limit),
    [keywords, limit],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
  );

  const { setNodeRef: setActiveDropZoneRef, isOver: isOverActive } =
    useDroppable({
      id: "active-drop-zone",
    });

  const handleRemoveKeywordFromActive = (keywordToRemove: string) => {
    const nextActive = activeKeywords.filter((k) => k !== keywordToRemove);
    const nextKeywords = [...nextActive, ...lockedKeywords];
    onChange(nextKeywords);
  };

  const handleRemoveKeywordFromLocked = (keywordToRemove: string) => {
    const nextLocked = lockedKeywords.filter((k) => k !== keywordToRemove);
    const nextKeywords = [...activeKeywords, ...nextLocked];
    onChange(nextKeywords);
  };

  const handleActiveChange = (nextActive: string[]) => {
    onChange([...nextActive.slice(0, limit), ...lockedKeywords]);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { list: ListId; keyword: string }
      | undefined;
    if (!data) return;
    setActiveDrag({ list: data.list, keyword: data.keyword });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const isFromLocked = activeId.startsWith("locked:");
    const keywordFromLocked = isFromLocked
      ? activeId.replace(/^locked:/, "")
      : null;

    // 1) Reorder within Active
    if (
      !isFromLocked &&
      activeId !== overId &&
      activeKeywords.includes(activeId) &&
      activeKeywords.includes(overId)
    ) {
      const oldIndex = activeKeywords.indexOf(activeId);
      const newIndex = activeKeywords.indexOf(overId);
      if (oldIndex === -1 || newIndex === -1) return;

      const newActive = arrayMove(activeKeywords, oldIndex, newIndex);
      onChange([...newActive, ...lockedKeywords]);
      return;
    }

    // 2) Drag from Locked -> Active (swap behavior)
    if (
      isFromLocked &&
      (activeKeywords.includes(overId) || overId === "active-drop-zone")
    ) {
      const keyword = keywordFromLocked!;
      if (!lockedKeywords.includes(keyword)) return;

      // Remove from locked
      const newLocked = lockedKeywords.filter((k) => k !== keyword);

      // Decide where to insert in active
      let insertIndex = activeKeywords.length;
      if (activeKeywords.includes(overId)) {
        insertIndex = activeKeywords.indexOf(overId);
      }

      let newActive = [...activeKeywords];
      newActive.splice(insertIndex, 0, keyword);

      // If over limit, demote last active to locked
      if (newActive.length > limit) {
        const demoted = newActive.pop()!;
        newLocked.push(demoted);
      }

      onChange([...newActive, ...newLocked]);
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
        {/* Active section */}
        <div className="space-y-2">
          {/* Input + add/remove handled by KeywordManager (list hidden here) */}
          <KeywordManager
            keywords={activeKeywords}
            onChange={handleActiveChange}
            maxKeywords={limit}
            minKeywords={1}
            placeholder="e.g. saas, startup, marketing"
            label="Active keywords"
            showCounter
            hideList
          />

          {/* Draggable view of active list */}
          {activeKeywords.length > 0 && (
            <div
              ref={setActiveDropZoneRef}
              className={`flex flex-wrap gap-2 pt-2 rounded-md border border-dashed ${
                isOverActive ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <SortableContext
                items={activeKeywords}
                strategy={verticalListSortingStrategy}
              >
                {activeKeywords.map((keyword) => (
                  <ActiveKeywordItem
                    key={keyword}
                    keyword={keyword}
                    onRemove={handleRemoveKeywordFromActive}
                  />
                ))}
              </SortableContext>
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            These are the keywords we actively use to find Reddit posts.
          </p>
        </div>

        {/* Locked section */}
        {lockedKeywords.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-muted-foreground">
                Locked keywords
              </h3>
              <span className="text-xs font-semibold text-amber-500">
                Drag up to activate
              </span>
            </div>

            <SortableContext items={lockedKeywords.map((k) => `locked:${k}`)}>
              <div className="flex flex-wrap gap-2">
                {lockedKeywords.map((keyword) => (
                  <LockedKeywordItem
                    key={keyword}
                    keyword={keyword}
                    onRemove={handleRemoveKeywordFromLocked}
                  />
                ))}
              </div>
            </SortableContext>

            <p className="text-xs text-muted-foreground">
              You&apos;ve saved more than {limit} keywords. We only use the
              first {limit} with your current plan. Drag a locked keyword into
              the active list to swap it in.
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
                <span>{activeDrag.keyword}</span>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="opacity-60 px-2 py-1 flex items-center gap-1"
              >
                <span className="mr-1 cursor-grab">⋮⋮</span>
                <span>{activeDrag.keyword}</span>
              </Badge>
            )
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

