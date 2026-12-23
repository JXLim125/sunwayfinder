import { notFound } from "next/navigation";

export { metadata } from "@/app/not-found";
export const dynamic = "force-dynamic";

/** Every address under /staff that no page has. */
export default async function MissingStaffPage() {
  notFound();
}
