export function sidebarListRows(list: HTMLElement) {
  return Array.from(
    list.querySelectorAll<HTMLElement>(
      ":scope > :not(:has(> [data-sidebar-section-rows])), :scope > li > [data-sidebar-section-rows] > li",
    ),
  );
}
