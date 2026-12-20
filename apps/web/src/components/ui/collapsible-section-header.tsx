import type { ComponentProps, ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "../../lib/utils";

const tones = {
  muted: { label: "text-sidebar-muted-foreground", line: "bg-sidebar-border/50" },
  emphasized: { label: "text-sidebar-foreground/80", line: "bg-sidebar-foreground/25" },
  strong: { label: "text-sidebar-foreground", line: "mx-2 bg-sidebar-section-rule" },
  accent: { label: "text-primary", line: "bg-primary/50" },
} as const;

const sizes = {
  default: { text: "text-xs", chevron: "size-3" },
  large: { text: "text-sm", chevron: "size-3.5" },
} as const;

export function CollapsibleSectionHeader({
  children,
  expanded,
  tone = "muted",
  variant = "default",
  size = "default",
  accessory,
  icon,
  ...buttonProps
}: Omit<ComponentProps<"button">, "className" | "style" | "aria-expanded"> & {
  expanded: boolean;
  tone?: keyof typeof tones;
  variant?: "default" | "panel" | "sidebar";
  size?: keyof typeof sizes;
  accessory?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <button
      {...buttonProps}
      type="button"
      aria-expanded={expanded}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 rounded-md text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
        sizes[size].text,
        variant === "sidebar" ? "min-h-8 py-1" : "h-8",
        variant === "panel" ? "ps-2 pe-2.5" : "px-2",
        tones[tone].label,
      )}
    >
      {icon}
      <span
        data-sidebar-section-title={variant === "sidebar" ? "" : undefined}
        className="min-w-0 truncate"
      >
        {children}
      </span>
      <span
        aria-hidden
        // A header with a trailing count drops its rule so it doesn't read as a leader, except
        // the strong one, whose rule runs from the label to the count.
        className={cn(
          "h-px min-w-2 flex-1",
          tones[tone].line,
          accessory && tone !== "strong" && "invisible",
        )}
      />
      {accessory}
      <ChevronDownIcon
        aria-hidden
        className={cn(
          "shrink-0 transition-transform",
          sizes[size].chevron,
          !expanded && "-rotate-90",
        )}
      />
    </button>
  );
}

export function SectionHeaderStatus({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 text-3xs leading-none text-destructive-foreground">{children}</span>
  );
}
