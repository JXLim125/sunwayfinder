import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SECURITY_OFFICE } from "@/lib/places";
import { Browse } from "./browse";

export default function HomeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Browse>{children}</Browse>

      <section className="collect wrap">
        <h2>
          How to get your item <em>back</em>
        </h2>
        <ol>
          <li>
            <h3>Say it is yours</h3>
            <p>Open the item, press “This is mine” and describe something only the owner knows.</p>
          </li>
          <li>
            <h3>Security compares</h3>
            <p>Only security reads your words. My reports shows you the answer.</p>
          </li>
          <li>
            <h3>Take it home</h3>
            <p>{SECURITY_OFFICE}. Bring your student or staff ID. Security takes a photo of you with the item, if
              you agree.</p>
          </li>
        </ol>
      </section>

      <section className="missing wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/art/lost-box.svg"
          alt="A lost property box with an umbrella, a teddy bear, a bottle and a calculator"
          width={400}
          height={300}
          loading="lazy"
        />
        <div>
          <h2>Not in the cabinet?</h2>
          <p>Write one sentence about what you lost, or search with your own photo of it. You need to log in first.</p>
          <div className="row">
            <Button href="/report?kind=lost">Report a lost item</Button>
            <Button href="/find" variant="secondary">
              Search by photo
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
