import { siteKind } from "@/lib/site";
import { FooterFrame } from "./footer-frame";
import Link from "./link";

/** On the staff site Privacy is a page of the other site, so it opens in a new tab: there is no way back from it. */
export async function SiteFooter() {
  const staff = (await siteKind()) === "staff";
  return (
    <FooterFrame>
      <Link href="/privacy" target={staff ? "_blank" : undefined} className="py-3">
        Privacy{staff && <span className="sr"> (opens in a new tab)</span>}
      </Link>
    </FooterFrame>
  );
}
