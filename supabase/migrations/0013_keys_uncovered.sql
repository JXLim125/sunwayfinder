/*
Version 4.
The general rules of HOW TO CALL are at the top of 0001_init.sql, 0006_version2.sql and 0009_version3.sql. Only what is different is
here. Apply after 0012. No function, argument, right or row changes.

WHY
  AI now finds nothing to cover on a photo of keys, as rule 9 wants. But items.photo_never was still true for keys (0004), so
  save_ai_photo saved such a photo as 'hidden', decide_photo answered sensitive_item and approved_photo_is_safe refused it: the
  site showed "No photo", and each time staff opened the item a new check started and ended hidden again.

CHANGED
  items.photo_never is now true only for a card (as PHOTO_NEVER in src/lib/types.ts). A card always has text, so an approved card
    still needs at least one box or a blurred copy. Keys are now like a wallet or phone: sensitive (no brand or description in
    public), and their photo is public when approved, also with no box. Loose cash (is_cash) is unchanged: only blurred.
  Every reader of photo_never follows by itself: approved_photo_is_safe, save_ai_photo, decide_photo, correct_category,
    shortlist_items (photo_never false for keys), private.public_items (so list_public_items, count_public_items and public_item; a key
    photo is shown also to calls without photos_all), and /api/photo, which shows every approved copy.
  Rows already there keep every value. Key photos that AI hid (photo_by 'ai') stay hidden until they are checked again; they are in
    photos_to_check.

The column is dropped and added again, because `alter column ... set expression` needs Postgres 17. The constraint depends on it.
*/

alter table public.items drop constraint approved_photo_is_safe;
alter table public.items drop column photo_never;
alter table public.items
  add column photo_never boolean not null generated always as (category = 'card') stored,
  add constraint approved_photo_is_safe check (photo_status <> 'approved' or photo_blurred or (redacted_path is not null and not is_cash
    and (not photo_never or coalesce(redaction_boxes <> '[]', false))));
