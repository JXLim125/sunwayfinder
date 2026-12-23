import { Suspense, type ReactNode } from "react";
import { StaffFrame, TodoCount } from "@/components/staff-frame";
import { requireStaff } from "@/lib/auth";
import { siteUrl } from "@/lib/site";
import { countTodo, readItems, readRequests, sortTodo } from "./items-data";
import "./staff.css";

/**
 * The menu around every staff page. It is not drawn again when the page changes, so it does not protect the pages:
 * each one checks the role itself, and this check only keeps the menu from others.
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const { fullName, role } = await requireStaff();
  return (
    <StaffFrame
      profile={{ fullName, role }}
      publicSite={siteUrl("PUBLIC_SITE_URL")}
      todo={
        <Suspense>
          <Todo />
        </Suspense>
      }
    >
      {children}
    </StaffFrame>
  );
}

async function Todo() {
  const rows = await Promise.all([readItems(), readRequests()]).catch(() => null); // the page says what is wrong
  return rows && <TodoCount read={{ count: countTodo(sortTodo(...rows)) }} />;
}
