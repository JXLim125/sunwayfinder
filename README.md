# SunwayFinder

A lost and found website for a campus, with AI. Final year project.

- Public site: https://sunwayfinder.vercel.app
- Staff site: https://sunwayfinder-desk.vercel.app

All people, items and reports on it are sample data.

## What it does

**Students**
- See the items at the security office, and search them by words, category and colour.
- Report a found or a lost item. AI fills in the form from a photo or a sentence, and the student checks it.
- Find a lost item with a photo or a description. AI compares it with the stored items.
- Ask for an item with "This is mine", and follow every report and request in My reports.
- Ask the help chat how the site works.

**Visitors without a login**
- See and search the items, and ask for one with "This is mine": name, phone number and a description, which only security sees.

**Security and admin**
- Receive items, give them a place on the shelf or in a box, and give them back to the owner.
- See the requests and the likely matches.
- See everything that was done in History, with Undo.

**Privacy**
- AI covers names, numbers and faces in a photo before other people see it. Wallets, phones and laptops get stricter rules.
- The database checks every role itself (row level security), not only the pages.

## Built with

Next.js, React, TypeScript and Tailwind CSS. Supabase for the database, the logins and the photos. The Claude API for the AI features. Vercel for hosting.

## Folders

| Folder | What is in it |
|---|---|
| `src/app` | the pages: `(public)`, `(member)` for students, `(staff)` for security and admin |
| `src/components` | the parts that several pages use |
| `src/lib` | logins, AI, photos and the database clients |
| `public` | the pictures and icons |
| `supabase` | the database: tables, rules and functions, and the script for the sample accounts |

## Run it

You need Node.js 22 or later, a Supabase project and a Claude API key.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. Never commit that file.
3. Run the files of `supabase/migrations` in your Supabase project, in the order of their numbers.
4. `npm run accounts` makes the sample accounts and writes their passwords to `accounts.local.md`, which git ignores.
5. `npm run dev`, then open http://localhost:3000. The staff site is the same program on port 3001: stop the first one, then `npm run dev -- -p 3001`.
