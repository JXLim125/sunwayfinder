import { notFound } from "next/navigation";
import { arrive } from "@/components/arrive";
import { MineShape } from "@/components/item-shape";
import { getProfile, requireMember, type Profile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ItemTop } from "./item-top";
import { Mine, type OwnRequest } from "./mine";
import { readItem } from "./read-item";
import type { PublicItem } from "../../public-item";

interface Props {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ mine?: string | string[] }>;
}

export default async function ItemPage({ params, searchParams }: Props) {
  const [{ ref }, { mine }] = await Promise.all([params, searchParams]);
  const [item, member] = await Promise.all([readItem(ref), getProfile("member")]);
  if (!item) notFound(); // the layout says it first
  // Before anything is sent, so a visitor gets a real redirect.
  if (mine === "1" && !member) await requireMember();

  return (
    <>
      <ItemTop />
      {await arrive(<MineShape />, ownPart(item, member))}
    </>
  );
}

async function ownPart(item: PublicItem, member: Profile | null) {
  // The database lets only students and lecturers ask: staff would answer their own request.
  if (member && member.role !== "member") {
    return <p className="mine-box hint">Only students and lecturers can ask for an item here. If this one is yours, ask a colleague to check it.</p>;
  }
  return <Mine refNo={item.ref_no} userId={member && member.id} request={member && (await lastRequest(item.id))} />;
}

/** The newest request of this person for this item. */
async function lastRequest(itemId: string): Promise<OwnRequest | null> {
  const { data, error } = await (await createClient()).rpc("my_requests");
  if (error) throw new Error("Could not read the requests", { cause: error });
  return (data as (OwnRequest & { item_id: string })[]).find((request) => request.item_id === itemId) ?? null;
}
