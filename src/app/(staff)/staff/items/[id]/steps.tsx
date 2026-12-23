import { Icon } from "@/components/icon";

/** Where the item is: Report, Receive, Give back. */
export function Steps({ status }: { status: "reported" | "stored" | "claimed" }) {
  const now = { reported: 1, stored: 2, claimed: 3 }[status];
  return (
    <ol className="steps" aria-label="Progress">
      {["Report", "Receive", "Give back"].map((name, i) => (
        <li
          key={name}
          className={i < now ? "ok" : i === now ? "now" : undefined}
          aria-current={i === now ? "step" : undefined}
        >
          {i < now ? <Icon name="tick" size={16} /> : <i>{i + 1}</i>}
          <span>{name}</span>
        </li>
      ))}
    </ol>
  );
}
