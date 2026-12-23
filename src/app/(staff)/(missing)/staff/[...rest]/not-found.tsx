import NotFound from "@/app/not-found";
import { getProfile } from "@/lib/auth";
import StaffLayout from "../../../staff/layout";
import StaffNotFound from "../../../staff/not-found";

/** With the menu for staff. Anybody else gets no login here: that would say that there is a staff area. */
export default async function MissingNotFound() {
  const role = (await getProfile())?.role;
  if (role !== "security" && role !== "admin") return <NotFound />;
  return (
    <StaffLayout>
      <StaffNotFound />
    </StaffLayout>
  );
}
