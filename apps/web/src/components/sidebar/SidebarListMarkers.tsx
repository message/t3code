import { type SidebarSectionHeaderSpacing } from "@t3tools/contracts/settings";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useLayoutEffect } from "react";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { ActivityShimmerOverlay } from "../chat/TimelineRowParts";
import {
  animateSidebarLayoutChanges,
  sidebarMarkerId,
  type SidebarListMarker,
} from "../Sidebar.logic";
import { SIDEBAR_SORTABLE_DRAG_DISABLED } from "./SidebarThreadRow";

export const SIDEBAR_STICKY_SECTION_HEADER_CLASS_NAME =
  "sticky top-0 z-10 -mx-(--sidebar-content-inset) bg-sidebar surface-grain px-(--sidebar-row-content-inset)";

const SIDEBAR_SECTION_HEADER_PRESETS: Record<
  SidebarSectionHeaderSpacing,
  {
    readonly padding: string;
    readonly size: "default" | "large";
    readonly icon: string;
    readonly badge: string;
  }
> = {
  compact: {
    padding: "py-0",
    size: "default",
    icon: "size-3.5",
    badge: "px-1.5 text-3xs/[1.6]",
  },
  default: {
    padding: "py-1",
    size: "large",
    icon: "size-4",
    badge: "px-1.5 text-2xs/[1.5]",
  },
};

export function useSidebarSectionHeaderSpacingClassName(): string {
  const spacing = useClientSettings((settings) => settings.sidebarSectionHeaderSpacing);
  return SIDEBAR_SECTION_HEADER_PRESETS[spacing].padding;
}

// The section list bounds the sticky header while the outer list remains the sort context.
export function SidebarListSection({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <li
      role="presentation"
      className={cn("flex list-none flex-col not-last:has-[>ul>li.sticky]:-mb-px", className)}
    >
      <ul role="presentation" data-sidebar-section-rows="" className="flex flex-1 flex-col gap-px">
        {children}
      </ul>
    </li>
  );
}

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

type SidebarSectionToggleProps = {
  section: "drafts" | "inbox" | "working" | "snoozed" | "settled";
  label: ReactNode;
  icon: LucideIcon;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  isDropTarget?: boolean | undefined;
  "data-testid"?: string;
};

type SidebarGroupHeading = Omit<SidebarSectionToggleProps, "section"> & {
  section: "drafts" | "inbox";
};

export function SidebarSectionToggle({ icon: Icon, section, ...props }: SidebarSectionToggleProps) {
  const spacing = useClientSettings((settings) => settings.sidebarSectionHeaderSpacing);
  const preset = SIDEBAR_SECTION_HEADER_PRESETS[spacing];
  const rowGroup = section === "drafts" || section === "inbox" ? "group" : "shelf";
  return (
    <CollapsibleSectionHeader
      onClick={props.onToggle}
      expanded={props.expanded}
      tone={props.isDropTarget ? "accent" : "strong"}
      variant="sidebar"
      size={preset.size}
      icon={
        <Icon aria-hidden data-sidebar-section-icon="" className={cn("shrink-0", preset.icon)} />
      }
      data-sidebar-row={`${rowGroup}:${section}`}
      data-sidebar-section-header={section}
      data-testid={props["data-testid"]}
      accessory={
        <span
          data-sidebar-section-badge=""
          className={cn(
            "shrink-0 rounded-full bg-sidebar-count-badge font-semibold tabular-nums",
            preset.badge,
          )}
        >
          {props.count}
        </span>
      }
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
  const spacingClassName = useSidebarSectionHeaderSpacingClassName();
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      // The headless settled marker sits between its header and first row, so it continues the section.
      card={props.heading ? "head" : props.marker === "settled-placeholder" ? "row" : undefined}
      className={
        props.heading
          ? cn(SIDEBAR_STICKY_SECTION_HEADER_CLASS_NAME, spacingClassName)
          : "relative mx-0.5 -mb-px h-0"
      }
      // Revealing on every drag scrolls the list out from under the pointer.
      revealOverflow={
        props.marker === "settled-placeholder" && props.showHint && props.isDropTarget
      }
    >
      {props.heading ? (
        <SidebarSectionToggle {...props.heading} data-testid="sidebar-inbox-toggle" />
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
  icon: LucideIcon;
  /** A trailing count. */
  count: number;
  /** Runs the chat's activity shimmer over the label. */
  shimmer?: boolean;
  isDropTarget?: boolean;
  sticky?: boolean | undefined;
  toggle: { expanded: boolean; onToggle: () => void };
}) {
  const spacingClassName = useSidebarSectionHeaderSpacingClassName();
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
      className={cn(
        props.sticky ? SIDEBAR_STICKY_SECTION_HEADER_CLASS_NAME : "relative mx-0.5",
        spacingClassName,
      )}
    >
      <SidebarSectionToggle
        section={shelf}
        {...props.toggle}
        icon={props.icon}
        count={props.count}
        isDropTarget={props.isDropTarget}
        data-testid={`sidebar-${shelf}-shelf-toggle`}
        label={
          props.shimmer ? (
            <span
              ref={observeVisibleAnimation}
              className="relative block truncate text-sidebar-muted-foreground"
            >
              {props.label}
              <ActivityShimmerOverlay>{props.label}</ActivityShimmerOverlay>
            </span>
          ) : (
            props.label
          )
        }
      />
    </SortableSidebarMarker>
  );
}
