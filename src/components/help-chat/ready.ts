import { SECURITY_OFFICE } from "@/lib/places";

// Not in panel.tsx: that file is a client file, and the server needs these fixed answers too (src/lib/ai/help-topic.ts).
export const READY = [
  {
    question: "How do I report?",
    answer:
      "Log in with your ID, press Report and choose Lost or Found. Write one sentence, such as “I found a black wallet at the library yesterday”, and the form fills itself in. Check it and send it. If you found something, bring it to the security office and say the reference number.",
  },
  {
    question: "How do I get my item back?",
    answer: `Open the item on the Home page and press “This is mine”. You can do this without a login. Then go to the ${SECURITY_OFFICE}. Bring your student card or another ID, and the reference number. Security asks about details that are not on the website, and then gives you the item.`,
  },
  {
    question: "Where is the security office?",
    answer: `${SECURITY_OFFICE}. The opening hours are not on this website.`,
  },
  {
    question: "What is private?",
    answer:
      "Before a photo is public, names and numbers on cards and ID, screens with messages, and written names, addresses and phone numbers are covered with black bars, and loose money is blurred. Keys, faces and plain wallpapers stay visible. For a wallet, card, phone, laptop or keys, everyone sees only the type, colour, place and date, and the covered photo. The amount of money in an item is never public. The Privacy page says what is stored and who sees it.",
  },
];
