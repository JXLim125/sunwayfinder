import type { Metadata } from "next";
import type { ReactNode } from "react";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import { TodoCounted } from "@/components/staff-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { daysSinceReceived } from "./dates";
import { countTodo, readItems, readRequests, sortTodo } from "./items-data";
import { ItemPicker } from "./item-picker";
import { AllRow, ItemRow, Job } from "./job";
import { OverdueItems } from "./overdue-items";
import { withPhotos } from "./photo-urls";
import { buildPickItems } from "./pick-items";
import { rowsOrThrow, sortLocationsByLabel, type StaffLocation } from "./queries";
import { StaffPage } from "./staff-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "To do | SunwayFinder" };
}

// Rows shown for jobs that have an "all" page ("30 days or more" and "90 days or more").
// Claims are not cut because no other page lists them: only the photos after these wait until they are near the screen.
const SHOWN = 3;

const TODAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** The row shows two lines of it, and the page of the item has all of it. */
const shortened = (words: string) => (words.length > 240 ? `${words.slice(0, 240).trimEnd()}…` : words);

export default async function TodoPage() {
  await requireStaff(); // before any read: a visitor never reaches the database
  return arrive(<Shape path="/staff" pressed={null} />, todoPage(readTodo()));
}

async function readTodo() {
  const supabase = await createClient();
  return Promise.all([
    supabase.from("locations").select("id, kind, label, active"),
    supabase.rpc("staff_numbers"),
    readItems(),
    readRequests(),
  ]);
}

async function todoPage(reads: ReturnType<typeof readTodo>) {
  const now = new Date();
  const [locationAnswer, numberAnswer, items, requests] = await reads;
  const locations = rowsOrThrow<StaffLocation>(locationAnswer);
  const [numbers] = rowsOrThrow<{ received_this_month: number; returned_this_month: number }>(numberAnswer);
  const label = new Map(locations.map((l) => [l.id, l.label]));
  const todo = sortTodo(items, requests, now);
  const count = countTodo(todo);
  const [asked, reports, overdue, old] = await Promise.all([
    withPhotos(todo.asked.map(({ item }) => item)),
    buildPickItems(todo.reports, { locations: label }),
    withPhotos(todo.overdue.slice(0, SHOWN)),
    withPhotos(todo.old.slice(0, SHOWN)),
  ]);
  // Only the first job is green, so there is one clear place to start.
  const first = (["asked", "reports", "overdue", "old"] as const).find((job) => todo[job].length > 0);

  return (
    <StaffPage
      title="To do"
      intro={
        count === 0
          ? TODAY.format(now)
          : `${count} ${count === 1 ? "thing" : "things"} to do. Start at the top.`
      }
      action={
        <Button href="/staff/report" variant="secondary">
          Hand in
        </Button>
      }
    >
      <TodoCounted count={count} />
      <div className="jobs">
        <TodoJob
          id="job-asked"
          first={first === "asked"}
          title="Someone says it is theirs"
          hint="Compare their words with the item."
          count={todo.asked.length}
          button={{ href: `/staff/items/${asked[0]?.id}`, label: "Compare and answer" }}
        >
          {asked.map((item, i) => {
            const own = todo.asked[i].requests;
            const [{ proof, guest_name, guest_phone }] = own;
            return (
              <ItemRow
                key={item.id}
                item={item}
                who={
                  guest_phone && (
                    <>
                      {guest_name} <Badge>Visitor</Badge> {guest_phone}
                    </>
                  )
                }
                note={`${own.length > 1 ? `${own.length} people: ` : ""}“${shortened(proof)}”`}
                first={first === "asked" && i < SHOWN}
              />
            );
          })}
        </TodoJob>
        {reports.length > 0 && (
          <Job
            id="job-reports"
            first={first === "reports"}
            count={reports.length}
            title="New reports"
            hint="A student brings an item that was reported online? Find it here, press Correct item, then receive it."
          >
            <ItemPicker items={reports} />
          </Job>
        )}
        <OverdueItems
          first={first === "overdue"}
          total={todo.overdue.length}
          items={overdue.map((item) => ({
            item,
            slotLabel: label.get(item.slot_id!) ?? "",
            days: daysSinceReceived(item.received_at, now),
          }))}
          boxes={sortLocationsByLabel(locations.filter((l) => l.kind === "box" && l.active)).map(
            ({ id, label: name }) => ({ id, label: name })
          )}
        />
        <TodoJob
          id="job-old"
          first={first === "old"}
          title="90 days or more"
          hint="Nobody came. Donate or dispose of these."
          count={todo.old.length}
          button={{ href: "/staff/items?status=old", label: "Choose what to delete" }}
          all="/staff/items?status=old"
        >
          {old.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              note={label.get(item.slot_id ?? item.box_id!) ?? ""}
              aside={`${daysSinceReceived(item.received_at, now)} days`}
              first={first === "old"}
            />
          ))}
        </TodoJob>
      </div>
      {count === 0 && (
        <EmptyState
          title="Nothing to do"
          description="Requests from owners, new reports and items that wait 30 days or more appear here."
          action={
            <Button href="/staff/shelf" variant="secondary">
              Look at the shelf
            </Button>
          }
        />
      )}
      {numbers && (
        <section className="month" aria-label="This month">
          <h2>This month</h2>
          <p>
            <b>{numbers.received_this_month}</b> received
          </p>
          <p>
            <b>{numbers.returned_this_month}</b> given back
          </p>
        </section>
      )}
    </StaffPage>
  );
}

/** A job with nothing in it leaves the page. */
function TodoJob({
  id,
  first,
  title,
  hint,
  count,
  button,
  all,
  children,
}: {
  id: string;
  first: boolean;
  title: string;
  hint: string;
  count: number;
  button: { href: string; label: string };
  /** A page with all of them, when there are more than the rows here. */
  all?: string;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <Job id={id} first={first} count={count} title={title} hint={hint}>
      <ul className="rs">
        {children}
        {all && count > SHOWN && <AllRow href={all} count={count} />}
      </ul>
      <Button href={button.href} variant={first ? "primary" : "secondary"}>
        {button.label}
      </Button>
    </Job>
  );
}
