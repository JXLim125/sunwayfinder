import { Children, type ReactNode } from "react";

// "F-0012", "A-10", "UW-2-5": short and with a digit. The split keeps them, at the odd places.
const CODE = /(?<![\w-])([A-Za-z0-9]{1,3}-(?=[\w-]*\d)[\w-]{1,9})(?![\w-])/;

/**
 * The same text, in which a reference, a slot and a room stay on one line: a browser ends a line after a hyphen.
 * Not right inside a flex box (a button, a badge), which would drop the spaces around them.
 */
export function OneLine({ children }: { children: ReactNode }) {
  return Children.map(children, (node) =>
    typeof node === "string"
      ? node.split(CODE).map((part, i) => (i % 2 ? <span key={i} className="code">{part}</span> : part))
      : node
  );
}
