import type { Metadata } from "next";
import { SECURITY_OFFICE } from "@/lib/places";
import { BackToList } from "../items/[ref]/back-to-list";

export const metadata: Metadata = { title: "Privacy | SunwayFinder" };

export default function PrivacyPage() {
  return (
    <div className="wrap mid privacy">
      <BackToList />
      <h1>Privacy</h1>
      <p className="lead">
        SunwayFinder is a student project with sample data. The accounts are made up, and it is not an official Sunway
        service. Please do not enter real private details.
      </p>

      <h2>What is stored</h2>
      <ul>
        <li>Your account: ID, name and role.</li>
        <li>Your reports: what you typed, the place, the date and your photo. Hidden data in a photo, such as GPS, is removed.</li>
        <li>“This is mine”: your description of the item, and the answer of security.</li>
        <li>“This is mine” without a login: also your name and phone number, stored with the claim.</li>
        <li>When an item is given back: name, ID number and, if the person agrees, a photo of the person with the item.</li>
        <li>What staff do with an item, with the time, their name and what it was before.</li>
        <li>How often you use the AI features each day, and wrong passwords with the network address. Both are only for the limits.</li>
        <li>For “This is mine” without a login, also the network address. It is only for the limits. It is used for one day, and erased when a later visitor sends one. For the public photos, too, the network address is counted for one minute, only for a limit, and not stored.</li>
      </ul>
      <p>
        A photo you use in “Find my item” is not stored. The site uses cookies only to keep you logged in, and to log you out 12 hours after you last used it. After “This is mine” without a login, your browser remembers the reference number of the item, so that its page can show it again. It also keeps a secret number, so that you can cancel the request on this device. There are no
        advertisements and no tracking.
      </p>

      <h2>Who sees it</h2>
      <ul>
        <li>
          <b>Everyone:</b> type, colours, place and date of items at the security office, and a photo in which private
          details are covered, or that is blurred as a whole. For most items also brand and description, but not for wallets, cards, phones, keys, laptops
          and valuables. A wallet may be open on its photo: names and numbers on ID and cards are covered, and money is blurred. Keys and faces stay visible.
        </li>
        <li>
          <b>You:</b> your own reports and requests.
        </li>
        <li>
          <b>Security and admin:</b> all reports, the descriptions of owners, the names and phone numbers of visitors, cash amounts and original photos. Each time
          somebody opens an original photo of a found item, it is written down.
        </li>
      </ul>

      <h2>What the AI reads</h2>
      <p>
        Photos, the sentences you type in the report form and your questions in the help chat go to Anthropic’s Claude API to
        be read. The AI fills in the form, compares photos, covers private details and answers questions about this site. It
        does not decide who gets an item: people do that.
      </p>

      <h2>How long it is kept</h2>
      <ul>
        <li>When you withdraw a report, its photo is erased.</li>
        <li>
          When security deletes an item or a lost report, it leaves the site, and only security and admin still see it, with
          its photo, so that a mistake can be undone. The photo is erased for good when they delete it from their history.
          A photo of the person who collected the item is erased at once.
        </li>
      </ul>
      <p>
        Everything else is kept until the project is finished. To delete your data earlier, ask here: {SECURITY_OFFICE}.
      </p>
    </div>
  );
}
