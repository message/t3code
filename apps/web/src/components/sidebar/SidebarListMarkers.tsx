import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type ReactNode, useLayoutEffect } from "react";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { ActivityShimmerOverlay } from "../chat/TimelineRowParts";
import {
  animateSidebarLayoutChanges,
  sidebarMarkerId,
  type SidebarListMarker,
} from "../Sidebar.logic";
import { SIDEBAR_SORTABLE_DRAG_DISABLED } from "./SidebarThreadRow";

function SortableSidebarMarker(props: {
  marker: SidebarListMarker;
  className?: string;
  children?: ReactNode;
  revealOverflow?: boolean;
  /** Where the marker sits in a section: index.css gaps after the section's last item. */
  card?: "head" | "row" | undefined;
  "data-testid"?: string;
}) {
  const { node, setNodeRef, transform, transition } = useSortable({
    id: sidebarMarkerId(props.marker),
    disabled: SIDEBAR_SORTABLE_DRAG_DISABLED,
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the projected drop box inside the scroll viewport as drag transforms move it
  useLayoutEffect(() => {
    if (props.revealOverflow && transform?.y !== undefined) {
      node.current?.firstElementChild?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [node, props.revealOverflow, transform?.y]);
  return (
    <li
      ref={setNodeRef}
      data-thread-selection-safe
      data-testid={props["data-testid"]}
      data-sidebar-card={props.card}
      className={cn("list-none", props.className)}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: props.marker.endsWith("-placeholder") ? "none" : transition,
        visibility: transform?.scaleY === 0 ? "hidden" : undefined,
      }}
    >
      {props.children}
    </li>
  );
}

export type SidebarGroupHeading = {
  /** The header's keyboard-navigation row id (`data-sidebar-row`). */
  rowId: string;
  label: string;
  icon: ReactNode;
  count: number;
  expanded: boolean;
  onToggle: () => void;
};

function SectionCount(props: { count: number }) {
  return (
    <span className="rounded-full bg-sidebar-count-badge px-1.5 text-3xs/4 font-semibold tabular-nums">
      {props.count}
    </span>
  );
}

/** Inbox and Drafts headers: the shelf headers' look and toggle, outside the shelf markers. */
export function SidebarGroupHeader(props: SidebarGroupHeading & { "data-testid"?: string }) {
  return (
    <CollapsibleSectionHeader
      onClick={props.onToggle}
      expanded={props.expanded}
      tone="strong"
      icon={props.icon}
      data-sidebar-row={props.rowId}
      data-testid={props["data-testid"]}
      accessory={<SectionCount count={props.count} />}
    >
      {props.label}
    </CollapsibleSectionHeader>
  );
}

export function SidebarSectionPlaceholder(props: {
  marker: "active-placeholder" | "settled-placeholder";
  label: string;
  /** Titles the group below with a collapsible header instead of leaving the marker zero-height. */
  heading?: SidebarGroupHeading | undefined;
  showHint: boolean;
  isDropTarget: boolean;
}) {
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      // The headless settled marker sits between its header and first row, so it continues the section.
      card={props.heading ? "head" : props.marker === "settled-placeholder" ? "row" : undefined}
      className={cn("relative mx-0.5", props.heading ? "h-8" : "-mb-px h-0")}
      // Revealing on every drag scrolls the list out from under the pointer.
      revealOverflow={
        props.marker === "settled-placeholder" && props.showHint && props.isDropTarget
      }
    >
      {props.heading ? (
        <SidebarGroupHeader {...props.heading} data-testid="sidebar-inbox-toggle" />
      ) : null}
      {props.showHint ? (
        <div
          className={cn(
            "absolute inset-x-0 top-0 flex h-9 items-center justify-center rounded-md border border-dashed border-sidebar-foreground/25 text-xs text-sidebar-foreground/80",
            props.isDropTarget && "border-primary/40 bg-primary/5 text-primary",
          )}
        >
          {props.label}
        </div>
      ) : null}
    </SortableSidebarMarker>
  );
}

export function SidebarDragBoundary(props: {
  marker: "pinned-header" | "pinned-divider";
  label: string;
  visible: boolean;
  isDropTarget: boolean;
}) {
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      className={cn("pointer-events-none relative mx-0.5 -mb-px", props.visible ? "h-6" : "h-0")}
    >
      {props.visible ? (
        <div className="sidebar-drag-boundary-label absolute inset-x-2 top-1 flex h-4 items-center gap-2">
          <span
            className={cn(
              "shrink-0 text-xs font-medium",
              props.isDropTarget ? "text-primary" : "text-sidebar-foreground/80",
            )}
          >
            {props.label}
          </span>
          <span
            aria-hidden
            className={cn(
              "h-px flex-1",
              props.isDropTarget ? "bg-primary/50" : "bg-sidebar-foreground/25",
            )}
          />
        </div>
      ) : null}
    </SortableSidebarMarker>
  );
}

export function SidebarSectionHeader(props: {
  marker: "working-header" | "snoozed-header" | "settled-header";
  label: string;
  icon: ReactNode;
  /** A trailing count. */
  count: number;
  /** Runs the chat's activity shimmer over the label. */
  shimmer?: boolean;
  className?: string;
  isDropTarget?: boolean;
  toggle: { expanded: boolean; onToggle: () => void };
}) {
  const shelf =
    props.marker === "working-header"
      ? "working"
      : props.marker === "snoozed-header"
        ? "snoozed"
        : "settled";
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      card="head"
      className={cn("relative mx-0.5 h-8", props.className)}
    >
      <CollapsibleSectionHeader
        data-sidebar-row={`shelf:${shelf}`}
        onClick={props.toggle.onToggle}
        expanded={props.toggle.expanded}
        tone={props.isDropTarget ? "accent" : "strong"}
        icon={props.icon}
        data-testid={`sidebar-${shelf}-shelf-toggle`}
        accessory={<SectionCount count={props.count} />}
      >
        {props.shimmer ? (
          <span
            ref={observeVisibleAnimation}
            className="relative block truncate text-sidebar-muted-foreground"
          >
            {props.label}
            <ActivityShimmerOverlay>{props.label}</ActivityShimmerOverlay>
          </span>
        ) : (
          props.label
        )}
      </CollapsibleSectionHeader>
    </SortableSidebarMarker>
  );
}
