import {
  isThreadSearchSortOrder,
  THREAD_SEARCH_SORT_ORDERS,
  type ThreadSearchSortOrder,
} from "@t3tools/client-runtime/state/thread-list";
import { msg, useGT, useMessages } from "gt-react";
import {
  ArrowUpDownIcon,
  CalendarArrowDownIcon,
  CalendarArrowUpIcon,
  ChevronDownIcon,
  ClockIcon,
  ListOrderedIcon,
} from "lucide-react";

import { Button } from "../ui/button";
import {
  Menu,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuTrigger,
} from "../ui/menu";

const SORT_OPTION_LABELS: Record<ThreadSearchSortOrder, string> = {
  relevance: msg("Best match"),
  updated_at: msg("Recently updated"),
  created_at: msg("Newest created"),
  oldest: msg("Oldest created"),
};

const SORT_OPTION_ICONS = {
  relevance: ListOrderedIcon,
  updated_at: ClockIcon,
  created_at: CalendarArrowDownIcon,
  oldest: CalendarArrowUpIcon,
} as const;

export function SidebarSearchSortMenu({
  value,
  onChange,
}: {
  readonly value: ThreadSearchSortOrder;
  readonly onChange: (next: ThreadSearchSortOrder) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const currentLabel = m(SORT_OPTION_LABELS[value]);

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost-muted"
            size="xs"
            aria-label={gt`Sort search results: ${{ sort: currentLabel }}`}
          />
        }
      >
        <ArrowUpDownIcon aria-hidden />
        <span>{currentLabel}</span>
        <ChevronDownIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end" width="content">
        <MenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (isThreadSearchSortOrder(next) && next !== value) onChange(next);
          }}
        >
          <MenuGroupLabel>{gt`Sort search results`}</MenuGroupLabel>
          {THREAD_SEARCH_SORT_ORDERS.map((sortOrder) => {
            const Icon = SORT_OPTION_ICONS[sortOrder];
            return (
              <MenuRadioItem key={sortOrder} value={sortOrder} closeOnClick>
                <span className="flex min-w-0 items-center gap-2">
                  <Icon aria-hidden className="size-3.5 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">
                    {m(SORT_OPTION_LABELS[sortOrder])}
                  </span>
                  <MenuRadioItemIndicator />
                </span>
              </MenuRadioItem>
            );
          })}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
