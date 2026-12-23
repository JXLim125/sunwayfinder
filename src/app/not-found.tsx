import type { Metadata } from "next";
import { HelpChat } from "@/components/help-chat";
import { Button } from "@/components/ui/button";
import { siteKind } from "@/lib/site";

export const metadata: Metadata = { title: "Page not found | SunwayFinder" };

export default async function NotFound() {
  // The staff site has no chat (/api/help is not there) and no public pages to send anyone to.
  if ((await siteKind()) === "staff")
    return (
      <main id="main-content">
        <div className="wrap lost404">
          <section className="cabinet">
            <h1>Page not found</h1>
            <p>There is no page at this address. Check it for a typing mistake, or start from To do.</p>
            <Button href="/staff">Go to To do</Button>
          </section>
        </div>
      </main>
    );
  return (
    <>
      {/* Ask AI, as on the public pages. Inside a public or student page that has it already, the button hides itself
          (help-button.tsx). */}
      <HelpChat />
      <main id="main-content">
        <div className="wrap lost404" data-not-found="">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="peek"
            src="/art/students-looking-over.svg"
            // This page is sent along with every other one. Without "lazy" each of them would load the picture.
            loading="lazy"
            alt="Three students look over the top of an empty cabinet"
            width={900}
            height={226}
          />
          <section className="cabinet">
            <h1>Page not found</h1>
            <p>There is no page at this address. Check it for a typing mistake, or start from the home page.</p>
            <Button href="/">Go to the home page</Button>
          </section>
        </div>
      </main>
    </>
  );
}
