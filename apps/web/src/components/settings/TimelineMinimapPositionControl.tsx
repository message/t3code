import { msg, useMessages } from "gt-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export function TimelineMinimapPositionControl() {
  const m = useMessages();
  const side = useClientSettings((settings) => settings.timelineMinimapSide);

  return (
    <ToggleGroup
      aria-label={m(msg("Timeline minimap position"))}
      value={[side]}
      onValueChange={([next]) => {
        if (next === "left" || next === "right") {
          void updateClientSettings({ timelineMinimapSide: next });
        }
      }}
    >
      <Toggle value="left">{m(msg({ context: "physical side of the screen" })`Left`)}</Toggle>
      <Toggle value="right">{m(msg({ context: "physical side of the screen" })`Right`)}</Toggle>
    </ToggleGroup>
  );
}
