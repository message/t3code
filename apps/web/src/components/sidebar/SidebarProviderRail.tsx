import { Toolbar } from "@base-ui/react/toolbar";
import type { ProviderDriverKind } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { LayersIcon } from "lucide-react";
import type { MouseEvent, ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { RAIL_BUTTON_CLASS_NAME } from "../chat/ModelPickerSidebar";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

function RailButton(props: {
  readonly label: string;
  readonly pressed: boolean;
  readonly onClick: (event: MouseEvent) => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="relative w-full">
      {props.pressed ? (
        <span className="pointer-events-none absolute top-1/2 -left-1 h-5 w-0.75 -translate-y-1/2 rounded-full bg-primary forced-colors:bg-[Highlight]" />
      ) : null}
      <Tooltip>
        <TooltipTrigger
          render={
            <Toolbar.Button
              type="button"
              aria-label={props.label}
              aria-pressed={props.pressed}
              className={cn(RAIL_BUTTON_CLASS_NAME, props.pressed && "bg-accent")}
              onClick={props.onClick}
            >
              {props.children}
            </Toolbar.Button>
          }
        />
        <TooltipPopup side="left" sideOffset={8} align="center">
          {props.label}
        </TooltipPopup>
      </Tooltip>
    </div>
  );
}

/**
 * Provider filter rail of the sidebar project picker. A click shows one provider, Shift adds or
 * removes one, and an empty selection means all of them.
 */
export function SidebarProviderRail(props: {
  readonly drivers: readonly ProviderDriverKind[];
  readonly selected: ReadonlySet<ProviderDriverKind>;
  readonly labelOf: (driver: ProviderDriverKind) => string;
  readonly onChange: (selected: ReadonlySet<ProviderDriverKind>) => void;
}) {
  const gt = useGT();
  const pick = (driver: ProviderDriverKind, additive: boolean) => {
    const onlyThis = props.selected.size === 1 && props.selected.has(driver);
    const next = new Set(additive ? props.selected : onlyThis ? [] : [driver]);
    if (additive && !next.delete(driver)) next.add(driver);
    props.onChange(props.drivers.every((item) => next.has(item)) ? new Set() : next);
  };

  return (
    <Toolbar.Root
      orientation="vertical"
      aria-label={gt`Filter providers`}
      className="flex w-11 shrink-0 flex-col gap-1 overflow-y-auto overscroll-contain border-r border-border/70 bg-muted/30 p-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <RailButton
        label={gt`All providers`}
        pressed={props.selected.size === 0}
        onClick={() => props.onChange(new Set())}
      >
        <LayersIcon aria-hidden className="size-4 text-muted-foreground" />
      </RailButton>
      {props.drivers.map((driver) => (
        <RailButton
          key={driver}
          label={props.labelOf(driver)}
          pressed={props.selected.has(driver)}
          onClick={(event) => pick(driver, event.shiftKey)}
        >
          <ProviderInstanceIcon
            driverKind={driver}
            displayName={props.labelOf(driver)}
            iconClassName="size-4"
          />
        </RailButton>
      ))}
    </Toolbar.Root>
  );
}
