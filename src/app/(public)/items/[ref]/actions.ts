"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { SECURITY_OFFICE } from "@/lib/places";
import { adminClient } from "@/lib/supabase/admin";
import { createClient, networkAddress } from "@/lib/supabase/server";
import {
  BAD_PHONE,
  cleanPhone,
  LONG_NAME,
  LONG_PROOF,
  nameProblem,
  NOT_CANCELLED,
  NOT_SENT,
  phoneProblem,
  proofProblem,
  type Answer,
} from "./answer";
import { readItem } from "./read-item";

const GONE = "This item is not in the cabinet any more. It may be back with its owner.";

// The errors of ask_for_item(), last changed in 0018_history_and_free_text.sql.
const ERRORS: Record<string, Answer> = {
  bad_proof: { field: LONG_PROOF },
  item_not_found: { error: GONE },
  already_asked: { error: "You already asked for this item. My reports shows the answer of security." },
  too_many_open: { error: "You already asked for 3 items. Cancel one of them in My reports, then ask for this one." },
  too_many_today: { error: `You asked 10 times today. Try again tomorrow, or go to the ${SECURITY_OFFICE}.` },
  not_allowed: { error: "Staff cannot ask for an item here. Ask a colleague to check it." },
};

// The errors of ask_for_item_as_visitor() in 0019_visitor_claims.sql.
const VISITOR_ERRORS: Record<string, Answer> = {
  bad_name: { nameField: LONG_NAME },
  bad_phone: { phoneField: BAD_PHONE },
  bad_proof: { field: LONG_PROOF },
  item_not_found: { error: GONE },
  already_asked: { error: `This phone number already asked for this item. Go to the ${SECURITY_OFFICE} and bring your ID.` },
  too_many_open: { error: `This phone number already asked for 3 items. Go to the ${SECURITY_OFFICE} to ask for this one.` },
  too_many_today: { error: `Too many people asked from this network today. Try again tomorrow, or go to the ${SECURITY_OFFICE}.` },
};

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** A form sends every new line as two signs, and the database would count both. */
const cleanProof = (typed: string) => typed.replace(/\r\n/g, "\n").trim();

function refresh(ref: string) {
  revalidatePath(`/items/${ref}`);
  revalidatePath("/my-reports");
}

export async function askForItem(_: Answer, form: FormData): Promise<Answer> {
  await requireMember();
  const typed = text(form, "proof");
  const proof = cleanProof(typed);
  const problem = proofProblem(proof);
  if (problem) return { field: problem, proof: typed };

  let ref: string;
  try {
    const item = await readItem(text(form, "ref"));
    if (!item) return { error: GONE, proof: typed };
    ref = item.ref_no;
    const { error } = await (await createClient()).rpc("ask_for_item", { item: item.id, proof });
    if (error) {
      if (error.message === "already_asked") refresh(ref);
      return { ...(ERRORS[error.message] ?? { error: NOT_SENT }), proof: typed };
    }
  } catch {
    return { error: NOT_SENT, proof: typed };
  }
  refresh(ref);
  redirect(`/my-reports?asked=${ref}`);
}

/** For anybody without a login, so the database function checks and limits everything again. */
export async function askAsVisitor(_: Answer, form: FormData): Promise<Answer> {
  const typed = { name: text(form, "name"), phone: text(form, "phone"), proof: text(form, "proof") };
  const proof = cleanProof(typed.proof);
  const problems = { nameField: nameProblem(typed.name), phoneField: phoneProblem(typed.phone), field: proofProblem(proof) };
  if (problems.nameField || problems.phoneField || problems.field) return { ...problems, ...typed };

  try {
    const item = await readItem(text(form, "ref"));
    if (!item) return { error: GONE, ...typed };
    const { error } = await adminClient().rpc("ask_for_item_as_visitor", {
      item: item.id,
      name: typed.name.trim(),
      phone: cleanPhone(typed.phone),
      proof,
      address: await networkAddress(),
    });
    if (error) return { ...(VISITOR_ERRORS[error.message] ?? { error: NOT_SENT }), ...typed };
  } catch {
    return { error: NOT_SENT, ...typed };
  }
  return { sent: true };
}

export async function cancelRequest(_: Answer, form: FormData): Promise<Answer> {
  await requireMember();
  try {
    const { error } = await (await createClient()).rpc("cancel_request", { id: text(form, "id") });
    const over = error?.message === "request_closed" || error?.message === "request_not_found";
    if (error && !over) return { error: NOT_CANCELLED };
    refresh(text(form, "ref"));
    return over ? { error: "This request was already answered or cancelled." } : { cancelled: true };
  } catch {
    return { error: NOT_CANCELLED };
  }
}
