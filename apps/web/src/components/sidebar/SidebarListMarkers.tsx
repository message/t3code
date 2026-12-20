import { type SidebarSectionHeaderSpacing } from "@t3tools/contracts/settings";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useLayoutEffect } from "react";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { observeResize } from "~/lib/observeResize";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { ActivityShimmerOverlay } from "../chat/TimelineRowParts";
import {
  animateSidebarLayoutChanges,
  sidebarMarkerId,
  type SidebarListMarker,
} from "../Sidebar.logic";
import { SIDEBAR_SORTABLE_DRAG_DISABLED } from "./SidebarThreadRow";

export const SIDEBAR_STICKY_SECTION_HEADER_CLASS_NAME =
  "sticky top-0 z-10 bg-sidebar surface-grain px-0.5";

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

const SIDEBAR_STICKY_HEADER_ATTR = "data-sidebar-sticky-header";

/**
 * Pushes each stuck section header up as the next section header meets it, so the flat list
 * transitions like grouped sticky headers instead of overlapping and slicing the previous label.
 */
export function createStickySidebarHeaders(list: HTMLUListElement) {
  const viewport = list.closest<HTMLElement>("[data-slot=scroll-area-viewport]");
  if (!viewport) return () => {};
  const offsets = new Map<HTMLElement, number>();
  const clear = (header: HTMLElement) => {
    if (offsets.delete(header)) header.style.removeProperty("translate");
  };
  const update = () => {
    const headers = [...list.querySelectorAll<HTMLElement>(`[${SIDEBAR_STICKY_HEADER_ATTR}]`)];
    const active = new Set(headers);
    for (const header of offsets.keys()) {
      if (!active.has(header)) clear(header);
    }
    if (headers.length < 2) {
      for (const header of headers) clear(header);
      return;
    }
    const rects = headers.map((header) => header.getBoundingClientRect());
    const pushes = new Array<number>(headers.length).fill(0);
    let nextTop = Infinity;
    for (let i = headers.length - 1; i >= 0; i--) {
      const header = headers[i]!;
      const rect = rects[i]!;
      const rawTop = rect.top - (offsets.get(header) ?? 0);
      const push = Math.min(0, nextTop - (rawTop + rect.height));
      pushes[i] = push;
      nextTop = rawTop + push;
    }
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i]!;
      const push = pushes[i]!;
      if (push === 0) {
        clear(header);
      } else {
        offsets.set(header, push);
        header.style.translate = `0 ${push}px`;
      }
    }
  };
  const stopResize = observeResize(list, update);
  const childObserver = new MutationObserver(update);
  childObserver.observe(list, { childList: true });
  const attrObserver = new MutationObserver(update);
  attrObserver.observe(list, {
    attributes: true,
    attributeFilter: [SIDEBAR_STICKY_HEADER_ATTR],
    subtree: true,
  });
  viewport.addEventListener("scroll", update, { passive: true });
  update();
  return () => {
    viewport.removeEventListener("scroll", update);
    childObserver.disconnect();
    attrObserver.disconnect();
    stopResize();
    for (const header of offsets.keys()) clear(header);
  };
}

function SortableSidebarMarker(props: {
  marker: SidebarListMarker;
  className?: string;
  children?: ReactNode;
  revealOverflow?: boolean;
  sticky?: boolean | undefined;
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
      data-sidebar-sticky-header={props.sticky ? "" : undefined}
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
      sticky={props.heading !== undefined}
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
  className?: string;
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
      sticky={props.sticky}
      className={cn(
        props.sticky ? SIDEBAR_STICKY_SECTION_HEADER_CLASS_NAME : "relative mx-0.5",
        spacingClassName,
        props.className,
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
