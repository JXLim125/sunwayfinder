import { BUILDINGS, PLACE_NAMES, SECURITY_OFFICE, buildingOf, isRoomCode, needsRoom } from "@/lib/places";

function buildCampusPlaces(): string {
  const lines: string[] = [];
  for (const building of BUILDINGS) {
    const named: string[] = [];
    const prefixes = new Set<string>();
    for (const place of PLACE_NAMES) {
      if (needsRoom(place) || buildingOf(place) !== building) continue;
      if (isRoomCode(place)) {
        prefixes.add(place.split("-")[0]);
      } else {
        const suffix = `, ${building}`;
        named.push(place.endsWith(suffix) ? place.slice(0, -suffix.length) : place);
      }
    }
    const codes = prefixes.size > 0 ? ` (room codes starting with ${[...prefixes].join(", ")})` : "";
    lines.push(`${building}: ${named.join("; ")}${codes}.`);
  }
  return lines.join("\n");
}

/**
 * Everything the help chat knows. When a page changes, change it here too. No private data belongs in this file, and no
 * web address: the server throws away an answer that has one.
 */
export const SITE_FACTS = `
WHAT IT IS. SunwayFinder is the lost and found website for the campus. It is a final year student project with sample data, not an official Sunway service. It works on phone, tablet and laptop.

LOG IN. Visitors can search the list of found items and ask for an item with "This is mine" without a login. To report or to search with a photo, log in with your student, lecturer or staff ID and password. There is no sign-up. Forgot your password: students and lecturers change it in iZone. The Log in page has the link. Five wrong passwords lock the login for 15 minutes.

FOUND SOMETHING. Press Report and choose Found. Type one sentence such as "I found a black wallet at the library yesterday", or add a photo, and AI fills in the form. Check it, then send it. Then bring the item to the security office and say the reference number, for example F-0020. The item appears in the public list only after security has received it. Photograph a wallet open or closed, a phone from the back and a laptop closed. What is private is covered before anybody sees the photo.

LOST SOMETHING. First search the list on the Home page by word, category or colour. Then press Report and choose Lost. After you send it, the site looks for stored items that may be yours and asks "Is this yours?". New items are compared when you come back, so look at My reports again. A result is only a possible match. One report is for one item.
In the form of a lost report there is also "Add a photo": an old photo of the item helps to find it, and only security sees it.

EDIT A REPORT. Open the report in My reports and press Edit. A lost report can be changed while it is open, a found report until security has received the item. The photo can be added or changed there too. Only the account that sent the report can edit it. After an edit of a lost report the possible matches are searched again.

SEARCH WITH A PHOTO. Press Find my item and add an old photo of your own item. AI compares it with the stored items and shows up to 3 possible matches. That photo is not stored. You can say when you lost it. 10 photo searches a day.

THIS IS MINE. Open the item and press "This is mine". Describe something that only the owner knows. One word is enough, more details help. Only security reads it. At most 3 open requests. Without a login, also type your name and phone number: only security sees them, and security may phone you. With a login, My reports shows the answer, and Cancel there takes the request back. A visitor opens the item again on the same device to see that it was sent. Cancel on that page takes the request back; on another device, tell security. More than one person may ask for an item, and security compares the descriptions.

GET IT BACK. Go to the ${SECURITY_OFFICE}. Bring your student card or another ID, and the reference number. Security asks you about details that are not on the website, takes a photo of you with the item if you agree, and gives it to you. Nobody can collect an item through this website or this chat. The opening hours are not on this website.

AFTER A REPORT. My reports shows each report with its state: waiting for security, at the security office, returned. You can take back a lost report while it is open, and a found report until security has received the item. When security finds your item or answers your request, you see a notice there after your next login. There are no emails or phone messages. A visitor without a login gets no notice: security may phone, or go to the security office.

WHAT IS PRIVATE. Before a photo is public, black bars cover what can be read on a card (name, number, bar code, address, signature), a screen that shows messages, names, numbers, accounts or notifications, and written names, addresses and phone numbers. Loose money is always blurred. Keys, faces (also the face photo on an ID, IC or student card, so the owner can be recognised), a dark screen and a screen with only a wallpaper, home screen or lock screen are not covered. When AI is not sure, the whole photo is blurred. Every photo is shown in one of these ways. For wallets, cards, phones, keys and laptops the public sees only colour, type, place and date and the covered photo. The amount of money in an item is never public. Money that you find is reported as "Other", with the name Cash.

YOUR DATA. The Privacy page, linked at the bottom of each page, says what is stored and who sees it. Sentences and photos are read by the Claude AI of Anthropic. Data is kept until the project is finished; ask security to delete it earlier.

HOW LONG. An item stays on the shelf for 30 days and then moves to a storage box. It can still be collected.

PLACES. For the place of an item, use the map, pick from the list or type it, for example a room code such as UW-2-5.

CAMPUS PLACES. Places on SunwayFinder's campus list, grouped by building (only the building and level shown here are known; opening hours and places not listed are not known):
${buildCampusPlaces()}

THIS CHAT. It answers questions about SunwayFinder and where places on this campus are, 15 a day. It cannot see items, reports, names or other private data, and it cannot change anything.
`.trim();
