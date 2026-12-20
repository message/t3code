import { msg, useMessages } from "gt-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export function SidebarSectionSpacingControl() {
  const m = useMessages();
  const spacing = useClientSettings((settings) => settings.sidebarSectionHeaderSpacing);

  return (
    <ToggleGroup
      aria-label={m(msg("Sidebar section spacing"))}
      value={[spacing]}
      onValueChange={([next]) => {
        if (next === "compact" || next === "default") {
          void updateClientSettings({ sidebarSectionHeaderSpacing: next });
        }
      }}
    >
      <Toggle value="compact">{m(msg({ context: "spacing preset" })`Compact`)}</Toggle>
      <Toggle value="default">{m(msg({ context: "spacing preset" })`Default`)}</Toggle>
    </ToggleGroup>
  );
}
