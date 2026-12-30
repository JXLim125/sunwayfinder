# SunwayFinder

A lost and found website for a campus, with AI. Final year project.

- Public site: https://sunwayfinder.vercel.app
- Staff site: https://sunwayfinder-desk.vercel.app

All people, items and reports on it are sample data. It is not an official Sunway service.

<img src="docs/screenshots/home.png" alt="Home page with the search and the categories" width="800">

## What it does

- **Students and lecturers** report a lost or found item. AI fills in the form from a photo or a sentence, and the person checks it.
- They look for a lost item with words, a category or a photo. AI compares the photo with the stored items.
- They ask for an item with "This is mine" and follow the answer in My reports.
- **Visitors** without a login can search the list and ask for an item too.
- **Security** receives the items, gives each one a place, answers the requests and gives the items back.
- AI never decides who gets an item. People do that.

### Who can do what

| | Visitor | Student or lecturer | Security | Admin |
|---|---|---|---|---|
| Search the list of found items | Yes | Yes | Yes | Yes |
| Ask for an item with "This is mine" | Yes, with name and phone number | Yes | No | No |
| Cancel an own request | On the same device | Yes | No | No |
| Report a lost or found item | No | Yes | Yes | Yes |
| Search with a photo | No | Yes | Yes | Yes |
| Help chat | Ready answers only | Yes | Yes | Yes |
| Receive, move, correct and give back items | No | No | Yes | Yes |
| Answer requests, link lost reports with items | No | No | Yes | Yes |
| See original photos, amounts of money and names | No | No | Yes | Yes |
| Delete items and reports, and use History with Undo | No | No | Yes | Yes |
| See who collected an item that was deleted later | No | No | No | Yes |
| Change the size of the shelf | No | No | No | Yes |
| Download all items as a table (CSV) | No | No | No | Yes |

## How it works

The way of an item, from lost or found to returned:

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 110, "nodeSpacing": 16, "rankSpacing": 30, "padding": 8}}}%%
flowchart TD
    F["Someone finds an item"] --> FR["Found report: AI fills in the form"]
    FR --> D["The finder brings it to the security office"]
    D --> S["Security receives it and puts it on the shelf"]
    S --> P["Item is in the public list, its photo covered or blurred"]
    L["Someone loses an item"] --> LR["Lost report, or a search by words or photo"]
    P --> M{"Possible match?"}
    LR --> M
    M -- "yes" --> C["This is mine: describe what only the owner knows"]
    M -- "not yet" --> W["The report stays open. Opening it compares again"]
    W --> M
    C --> A{"Does security agree?"}
    A -- "yes" --> K["Item is kept for this person"]
    A -- "no" --> X["Request declined. The item stays in the list"]
    K --> R["Owner comes with an ID and answers questions"]
    R --> G["Item is given back and recorded in History"]
```

- An item can also come to the desk without a report. Security then enters it there with Hand in.
- Security can link a lost report with an item without a request. The owner then sees a notice in My reports.
- Each item has its own slot on the shelf. When the shelf is full, the oldest item goes to a storage box.
- After 30 days, To do asks staff to move an item to a box. After 90 days, it asks them to donate or dispose of it. Nothing moves by itself.
- For a wallet or loose money, security must enter the amount. The public never sees it.

## AI features

All of them use the Claude API. The limits are for one person and one day, and the day starts at midnight in Kuala Lumpur.

| Feature | What it does | Where | Limit a day |
|---|---|---|---|
| Fill in the form | Reads a photo, a sentence or both, and fills in the report | Report, and Hand in for staff | 20 |
| Search with a photo | Shows up to 3 stored items that may be the same one | Find my item, and a lost report with a photo | 10 |
| Cover private details | Finds what is private in the photo of a found item | By itself, after a photo is added | 10 for students and lecturers. No own limit for staff |
| Help chat | Answers questions about the site and places on campus | Public and student pages | 15 |

- The whole site has 300 AI calls a day. A photo search and a photo check each count as two.
- A photo check that needs a second try counts twice, for the person too.
- The ready answers of the help chat do not count.
- When a limit is reached, people can still fill in the form by hand and search by words. A photo that was not checked stays blurred.
- Possible matches by words, for lost reports and for security, need no AI call and have no limit.

### What happens to a photo

This happens to the photo of a found item before the public sees it:

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 110, "nodeSpacing": 16, "rankSpacing": 30, "padding": 8}}}%%
flowchart TD
    U["Photo of a found item"] --> O["Hidden data, such as GPS, is removed"]
    O --> B["The whole photo is blurred first"]
    B --> Q{"Loose money?"}
    Q -- "no" --> AI["AI marks what is private. The site paints it black"]
    AI --> L{"AI looks again: all covered?"}
    L -- "yes" --> V["Covered photo"]
    L -- "not sure" --> Z["Photo stays blurred"]
    Q -- "yes" --> Z
    V --> P["Public when security has the item"]
    Z --> P
```

- **Covered:** writing on cards, such as names, numbers and bar codes. Screens with messages or other private content. Written names, addresses and phone numbers. Money in an open wallet.
- When AI is not sure after it looked again, the site makes the black shapes wider and AI looks one more time.
- **Blurred as a whole:** loose money, every photo where AI is not sure, and a card on which AI covered nothing.
- **Visible:** faces and keys stay visible, so that the owner can recognise the item. This includes the face photo on an ID card.
- Staff can hide a photo. Only staff see the original, and History records each time somebody opens it.

## Privacy and security

- For wallets, cards, phones, keys, laptops, earphones, watches, jewellery, other electronics and money, the public does not see the brand and the description. Security uses them to check the owner.
- Only security and admin read what a person writes in "This is mine", and the name and phone number of a visitor.
- The photo in Find my item is not stored.
- The database checks every role itself (row level security and checks in its functions), not only the pages.
- All photo folders are private. The public gets only the covered or blurred copy.
- Five wrong passwords lock the login for 15 minutes. A login ends 12 hours after the last use.
- Photos, report sentences and help questions go to the Claude API. The [Privacy page](https://sunwayfinder.vercel.app/privacy) says what is stored and who sees it.

## Built with

- Next.js, React, TypeScript and Tailwind CSS
- Supabase for the database, the logins and the photos
- The Claude API for the AI features
- Vercel for hosting

One program serves both sites. The address decides which one a person gets.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 110, "nodeSpacing": 16, "rankSpacing": 30, "padding": 8}}}%%
flowchart TD
    B["Browser"] --> P["Public site"]
    B --> S["Staff site"]
    P --> N["One Next.js program on Vercel"]
    S --> N
    N --> D["Supabase: database, logins, photos"]
    N --> C["Claude API: reads text and photos"]
    C ~~~ D
```

## Folders

| Folder | What is in it |
|---|---|
| `src/app` | the pages: `(public)`, `(member)` for students and lecturers, `(staff)` for security and admin |
| `src/components` | the parts that several pages use |
| `src/lib` | logins, AI, photos, campus places and the database clients |
| `src/proxy.ts` | keeps the public and the staff site apart |
| `public` | the pictures and icons |
| `demo` | what `npm run demo` needs: a small stand-in for the database, and three made-up people |
| `supabase` | the database: tables, rules and functions, and the script for the sample accounts |
| `tests` | the automated tests of `npm test`, and in `browser` those with a robot browser |
| `docs/screenshots` | the picture on this page |

## Try it without a database

You only need Node.js 22.15 or later.

1. `npm install`
2. `npm run demo`

This starts the public site and the staff site on your computer with empty lists and no database. The terminal prints both addresses and three made-up logins (student, security and admin). Nothing is saved, AI is off, and `Ctrl-C` stops it.

## Run it with a database

You need Node.js 22.15 or later, a Supabase project and a Claude API key.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. Never commit that file.
3. Run the files of `supabase/migrations` in your Supabase project, in the order of their numbers. There is no number 0011.
4. `npm run accounts` makes the sample accounts and writes their passwords to `accounts.local.md`, which git ignores. It stops and changes nothing when the database has other accounts already.
5. `npm run dev`, then open http://localhost:3000. The staff site is the same program on port 3001: stop the first one, then `npm run dev -- -p 3001` and open http://localhost:3001.

| Setting | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | the key for the Claude API |
| `ANTHROPIC_MODEL` | the name of a Claude model that reads images and supports structured outputs and the effort setting |
| `NEXT_PUBLIC_SUPABASE_URL` | the address of the Supabase project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | its publishable key |
| `SUPABASE_SECRET_KEY` | its secret key, only for the server |

These five are enough for `npm run dev`. A hosted site needs three more, which are not in `.env.example`:

| Setting | What it is |
|---|---|
| `STAFF_HOSTS` | the host names of the staff site, without `https://` and with commas between them. Without it, nobody can open the staff pages |
| `PUBLIC_SITE_URL` | the full address of the public site, for links from the staff site |
| `STAFF_SITE_URL` | the full address of the staff site, for the link that staff see on the public site |

The ZIP file of GitHub holds the website only. The tests come with `git clone`, so `npm run check` and `npm test` work only there. `npm run check` checks everything: the code rules, the tests, the build, the browser tests and the types, in this order. The build comes before the types, because it makes some of them. After `git config core.hooksPath .githooks`, it runs by itself before each push. The browser tests need their browser: run `npx playwright install chromium` one time, and again when the check asks for it. A robot browser then opens the public site and the staff site on this computer and tries the main things that a visitor, a student, security and an admin do. For that, the site is built with a made-up address and talks to a small stand-in (`demo`) with made-up people and items (`tests/browser`), never to Supabase or AI. That build works only for these tests, so run `npm run build` before `npm start`. `npm test` alone runs automated tests of some main rules of the code, such as covering private details in photos, without the database or AI.

## Limits of the project

- It has sample data and sample accounts. There is no sign-up and no connection to the student system of the university.
- It sends no emails and no phone messages. News is only in My reports, and a visitor gets none. Security may phone a visitor.
- AI can be wrong. A match is only a possible match, and AI can miss something private in a photo.
- Matching by words compares only the newest 500 stored items or open lost reports.
- The site is in English. The list of places and the maps are only for this campus.
- Old items and reports are not deleted by themselves.
