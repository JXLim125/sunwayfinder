import type { Area } from "@/lib/supabase/area";

export const homePath = (area: Area) => (area === "member" ? "/my-reports" : "/staff");
