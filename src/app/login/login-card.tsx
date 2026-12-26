import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { LoginCardFrame } from "@/components/page-heads";
import { getProfile } from "@/lib/auth";
import { siteKind } from "@/lib/site";
import { safeNext, type Area } from "@/lib/supabase/area";
import { wakeSupabase } from "@/lib/supabase/server";
import { homePath } from "./home-path";
import { LoginForm } from "./login-form";
import { loginReason } from "./login-reason";

export interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export async function LoginCard({ area, searchParams }: LoginPageProps & { area: Area }) {
  // src/proxy.ts answers so already. This is for an address that reaches the page without it.
  if (area === "staff" && (await siteKind()) !== "staff") notFound();
  const next = safeNext(area, (await searchParams).next);
  const here = await getProfile(area);
  // A staff member who is logged in still gets the form of the public side: a student can log in beside them.
  if (here && (area === "staff" || here.role === "member")) redirect(next ?? homePath(area));
  // After the page is sent, so it does not wait: Supabase is awake when the person presses Log in.
  after(wakeSupabase);
  return (
    <LoginCardFrame
      title={area === "staff" ? "Staff log in" : "Log in"}
      why={loginReason(next)}
      after={
        <p className="after">
          Forgot your password?{" "}
          {area === "staff" ? (
            "Ask an admin of SunwayFinder."
          ) : (
            <>
              Change it in{" "}
              <a href="https://izone.sunway.edu.my" target="_blank" rel="noopener">
                iZone<span className="sr"> (opens in a new tab)</span>
              </a>
              .
            </>
          )}
        </p>
      }
    >
      {/* From here, so that the browser file of the form does not name the staff login. */}
      <LoginForm label={area === "staff" ? "Staff ID" : "Student, lecturer or staff ID"} next={next} />
    </LoginCardFrame>
  );
}
