import type { ReactNode } from "react";
import { Icon } from "./icon";

/**
 * The filters of a search form. From 700 px the fields stand in the row of the form (`form.tools.items-t`).
 * On a phone they are in a panel above the menu, behind this button. The fields stay in the form in both.
 */
export function Filters({ count, children }: { count: number; children: ReactNode }) {
  return (
    <>
      <button type="button" className="btn fold-f" popoverTarget="filters">
        <Icon name="settings" size={20} />
        Filters{count > 0 && `\u00a0(${count})`}
      </button>
      <div id="filters" className="filters" popover="auto">
        {children}
      </div>
    </>
  );
}
