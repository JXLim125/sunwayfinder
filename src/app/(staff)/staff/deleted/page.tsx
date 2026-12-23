import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Deleted is a part of History since version 4.4. The old address stays for links that somebody saved. */
export default async function DeletedPage() {
  await requireStaff();
  redirect("/staff/activity");
}
