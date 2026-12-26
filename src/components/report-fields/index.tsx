"use client";

/*
 * The report form of students and staff: AI box with photo, item, colours, place with map, date, brand, description,
 * its messages, "Send it anyway?", and the offline banner.
 *
 *   <ReportForm today fill submit onSaved />
 *
 * today        the day in Kuala Lumpur: todayInKualaLumpur() of ./rules, from the server
 * fill         server action: check the login, then fillFromForm(profile.id, formData) of ./server
 * submit       server action: check the login, then createReport(formData, await createClient(), { kind }) of ./server.
 *              It may do more after that and return more: onSaved gets what it returns with ok: true. Wrong fields of
 *              your own go into fieldErrors as well. After a photo of a found item: after(() => checkItemPhoto(id)),
 *              which the default maxDuration of the page (300 s) leaves time for, so the page sets none.
 * onSaved      show what comes next in place of the form. A new `key` gives an empty form.
 * kind         a page for only one kind, for example "found" at the desk. Then nobody is asked.
 * startWith    the kind that is chosen when the page opens
 * submitLabel  the words on the button
 * edit         changes a report that is there: the form is filled in with it, there is no AI box, and `submit` calls
 *              editReport(formData, await createClient(), { kind, id }) of ./server
 * children     your own fields, before the button: ({ category, itemName, errors }) => …
 *              Give a field of your own the id `report-<name>`, and it gets the focus when errors[<name>] is set.
 * onFill, onUndo   with fields of your own: note their values in the one, and put these back in the other
 */

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { focusAndGlide, glide, reducedMotion } from "@/app/(public)/glide";
import Link from "@/components/link";
import { unstable_rethrow } from "next/navigation";
import { Icon } from "@/components/icon";
import { ItemPhoto, type ItemPhotoProps } from "@/components/item-photo";
import { PhotoInput } from "@/components/photo-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ColourPicker } from "@/components/ui/colour-picker";
import { DateField } from "@/components/ui/date-field";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { formatCategory } from "@/lib/format";
import { needsRoom } from "@/lib/places";
import { CATEGORIES, type Category, type FormDraft } from "@/lib/types";
import { emptyReport, filledByAi, type ReportValues } from "./draft";
import { PlaceField } from "./place-field";
import {
  asksRoom,
  FIRST_VALID_DATE,
  firstErrorFieldId,
  mapDbReportError,
  mapFillFailure,
  MAX_COLOURS,
  MAX_NAME,
  MAX_PLACE,
  missingPlace,
  photoHint,
  photoUse,
  type FillResult,
  type RefusedReport,
  type ReportFieldErrors,
  type ReportKind,
} from "./rules";
import "./report-fields.css";

const MAX_SENTENCE_LENGTH = 500;
const NO_DAY = "No day found, so today is filled in. Please check.";
const OFFLINE = "You are offline. Your text is kept.";
const onTouch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export interface ReportEdit {
  values: ReportValues;
  /** The photo that is there now. */
  photo: Pick<ItemPhotoProps, "src" | "state">;
  title: string;
  /** Where Cancel goes. */
  back: string;
}

export interface ReportDraft {
  values: ReportValues;
  photo: File | null;
  /** Typed as another colour, and not added yet. */
  colourTyped: string;
  /** The `startWith` of the form that held it. */
  startWith: ReportKind | null;
}

export interface ReportFormProps<Saved extends { ok: true }> {
  today: string;
  fill: (formData: FormData) => Promise<FillResult>;
  submit: (formData: FormData) => Promise<Saved | RefusedReport>;
  onSaved: (saved: Saved) => void;
  kind?: ReportKind;
  startWith?: ReportKind | null;
  submitLabel?: string;
  edit?: ReportEdit;
  /** What to start with, from an earlier visit. Not together with `edit`. */
  draft?: ReportDraft | null;
  /** Every change of what the form holds: typed, picked, or filled in by the AI. */
  onDraftChange?: (draft: ReportDraft) => void;
  /** The AI answer is about to be put in. */
  onFill?: () => void;
  /** The person took the last fill back. */
  onUndo?: () => void;
  children?: (form: { category: Category | ""; itemName: string; errors: ReportFieldErrors }) => ReactNode;
}

const watchConnection = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};
export function ReportForm<Saved extends { ok: true }>({
  today,
  fill,
  submit,
  onSaved,
  kind: onlyKind,
  startWith = null,
  submitLabel,
  edit,
  draft,
  onDraftChange,
  onFill,
  onUndo,
  children,
}: ReportFormProps<Saved>) {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<ReportValues>(
    () =>
      edit?.values ??
      (draft && {
        ...draft.values,
        // A link that says lost or found wins, but not when the form came from it already: then the person changed it.
        ...(startWith && startWith !== draft.startWith && { kind: startWith, kindChosen: true }),
      }) ??
      emptyReport(today, onlyKind ?? startWith)
  );
  const { sentence, category, itemName, colours, brand, place, room, date, description } = values;
  const kind = onlyKind ?? (values.kind || null);
  // All that the form holds, at once: the AI answer comes seconds later, and what was chosen meanwhile counts too.
  const held = useRef<ReportDraft>({ values, photo: draft?.photo ?? null, colourTyped: draft?.colourTyped ?? "", startWith });
  const hold = (patch: Partial<ReportDraft>) => {
    held.current = { ...held.current, ...patch };
    onDraftChange?.(held.current);
  };
  const set = (patch: Partial<ReportValues>) => {
    const next = { ...held.current.values, ...patch };
    setValues(next);
    hold({ values: next });
  };

  /** An address of the new photo, for its preview. */
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const hasPhoto = photo !== null;
  const [photoBusy, setPhotoBusy] = useState(false);
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine, () => true);

  const [aiError, setAiError] = useState<string | null>(null);
  /** The last fill: what it was read from, and the form right before it, for Undo. */
  const [filled, setFilled] = useState<{ from: string; values: ReportValues; noDay: boolean; colourTyped: string } | null>(null);
  const [aiNotes, setAiNotes] = useState<string[]>([]);
  const [noDay, setNoDay] = useState(false);
  const [undone, setUndone] = useState(false);
  const [aiPending, startAiTransition] = useTransition();

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ReportFieldErrors>({});
  const [similarTo, setSimilarTo] = useState<string | null>(null);
  const [submitPending, startSubmitTransition] = useTransition();

  // A new object for each result, so the same error twice moves the focus twice.
  const [focusTarget, setFocusTarget] = useState<{ id: string } | null>(null);
  useEffect(() => {
    // Not before the "Reading your…" line is gone: what leaves the page during a glide makes it overshoot.
    if (!focusTarget || aiPending) return;
    const target = document.getElementById(focusTarget.id);
    target?.focus({ preventScroll: true });
    const card = focusTarget.id === "report-ai-notices" ? target?.closest(".panel") : null;
    if (card) {
      // After a fill the card always goes to the top. glide() would stay where it is when the card is on screen already.
      card.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    } else glide(target, "nearest");
  }, [focusTarget, aiPending]);

  function showSubmitErrors(errors: ReportFieldErrors, message: string | null) {
    setFieldErrors(errors);
    setFormError(message);
    setFocusTarget({ id: firstErrorFieldId(errors) ?? "report-form-error" });
  }

  function clearFieldError(name: string) {
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  // What the AI reads, for the messages about it.
  const source = [sentence.trim() && "description", hasPhoto && "photo"].filter(Boolean).join(" and ");

  // A field keeps the message of an empty submit until it gets input, which an AI fill is not. A new key for each
  // field that the AI fills makes it again without the message, and a removed message is not read out.
  const [fillRounds, setFillRounds] = useState<Partial<Record<keyof ReportValues, number>>>({});

  function refill(next: Partial<ReportValues>) {
    set(next);
    setFillRounds((now) => ({
      ...now,
      ...Object.fromEntries(Object.keys(next).map((name) => [name, (now[name as keyof ReportValues] ?? 0) + 1])),
    }));
  }

  function applyDraft(read: FormDraft) {
    const { values: before, colourTyped } = held.current;
    const guessed = !read.date_given && !before.dateChosen;
    setFilled({ from: source, values: before, noDay: noDay && !before.dateChosen, colourTyped });
    onFill?.();
    refill(filledByAi(read, before));
    setNoDay(guessed);
    setAiNotes([
      ...(read.more_than_one_item ? ["You described more than one item. Send one report for each."] : []),
      ...(guessed ? [NO_DAY] : []),
    ]);
  }

  /** All that was typed after the fill goes too. The sentence and the photo stay. */
  function undoFill(before: NonNullable<typeof filled>) {
    hold({ colourTyped: before.colourTyped });
    refill({ ...before.values, sentence: held.current.values.sentence });
    onUndo?.();
    setNoDay(before.noDay);
    setAiNotes([]);
    setFilled(null);
    setFieldErrors({});
    setFormError(null);
    setUndone(true);
    document.getElementById("report-ai-notices")?.focus({ preventScroll: true }); // the button goes
  }

  function triggerAiFill() {
    // While a photo is shrunk, the button says so.
    if (aiPending || photoBusy || !formRef.current) return;
    if (onTouch()) (document.activeElement as HTMLElement | null)?.blur();
    const formData = new FormData(formRef.current);
    formData.set("kind", onlyKind ?? (values.kindChosen ? values.kind : ""));
    setAiError(null);
    setAiNotes([]);
    setFilled(null);
    setUndone(false);

    startAiTransition(async () => {
      let result: FillResult;
      try {
        result = await fill(formData);
      } catch (error) {
        unstable_rethrow(error); // the redirect to the login page
        result = { ok: false, error: navigator.onLine ? mapFillFailure("unavailable") : OFFLINE };
      }
      if (!result.ok) {
        if (result.photoError !== undefined) {
          setFieldErrors({ photo: result.photoError });
          setFocusTarget({ id: "report-photo-too" });
        } else {
          setAiError(result.error);
          setFocusTarget({ id: "report-ai-result" });
        }
        return;
      }

      applyDraft(result.draft);
      setFormError(null);
      const known = onlyKind || held.current.values.kindChosen || result.draft.kind;
      setFieldErrors(known ? {} : { kind: "Choose whether you lost or found the item." });
      setFocusTarget({ id: known ? "report-ai-notices" : "report-kind" });
    });
  }

  function handleSentenceKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms a word in a Chinese or Japanese keyboard.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      triggerAiFill();
    }
  }

  /** The one photo field, which stands in the details. */
  function photoInput() {
    const input = formRef.current?.elements.namedItem("photo");
    return input instanceof HTMLInputElement ? input : null;
  }

  /** Gives a pasted or dropped file to the photo field, as if the user had picked it there. Null takes the photo away. */
  function addPhoto(file: File | null | undefined) {
    const input = photoInput();
    if (!input || file === undefined) return;
    const transfer = new DataTransfer();
    if (file) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    // Text copied from an office program often has a picture of itself: then the text is meant.
    const { files, types } = event.clipboardData;
    if (files.length === 0 || types.includes("text/plain")) return;
    event.preventDefault();
    addPhoto(files[0]);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault(); // otherwise the browser opens the file and the form is gone
    addPhoto(event.dataTransfer.files[0]);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    if (event.currentTarget.checkValidity()) send(false);
  }

  function send(anyway: boolean) {
    if (submitPending || !formRef.current) return;
    const formData = new FormData(formRef.current);
    if (anyway) formData.set("send_anyway", "1");
    setSimilarTo(null);

    startSubmitTransition(async () => {
      let result;
      try {
        result = await submit(formData);
      } catch (error) {
        unstable_rethrow(error); // the redirect to the login page
        const message = navigator.onLine ? mapDbReportError(undefined).message : `${OFFLINE} Send it again when you are back online.`;
        showSubmitErrors({}, message);
        return;
      }
      if (result.ok) onSaved(result);
      else if (result.similarTo !== undefined) setSimilarTo(result.similarTo);
      else showSubmitErrors(result.fieldErrors, result.formError ?? null);
    });
  }

  const photoThere = edit && edit.photo.state !== "none";
  const photoError = photoProblem ?? fieldErrors.photo;
  const hint = photoHint(kind, category);
  const chooseKind = (next: ReportKind) => {
    set({ kind: next, kindChosen: true });
    clearFieldError("kind");
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate autoComplete="off">
      {!online && (
        <Alert className="rf-off">
          <p>{OFFLINE}</p>
        </Alert>
      )}
      {!edit && (
        <Card as="section" tone="green" className="mt-0">
          {onlyKind ? (
            <input type="hidden" name="kind" value={onlyKind} />
          ) : (
            <fieldset
              className="kinds"
              aria-describedby={fieldErrors.kind ? "report-kind-error" : undefined}
              onInvalidCapture={() => {
                setFieldErrors((prev) => ({ ...prev, kind: "Choose whether you lost or found the item." }));
                focusAndGlide(document.getElementById("report-kind"));
              }}
            >
              <legend>What are you reporting?</legend>
              <div>
                {(["found", "lost"] as const).map((one) => (
                  <label key={one}>
                    <input
                      id={one === "found" ? "report-kind" : undefined}
                      type="radio"
                      name="kind"
                      value={one}
                      required
                      checked={kind === one}
                      onChange={() => chooseKind(one)}
                    />
                    <span>I {one} an item</span>
                  </label>
                ))}
              </div>
              {/* An alert, because the red of an error line cannot be read on green. */}
              {fieldErrors.kind && (
                <div id="report-kind-error">
                  <Alert variant="error" className="flex-1">
                    <p>{fieldErrors.kind}</p>
                  </Alert>
                </div>
              )}
            </fieldset>
          )}

          <div
            className="tell"
            onPaste={handlePaste}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
            }}
            onDrop={handleDrop}
          >
            <label htmlFor="report-sentence">Tell us what happened</label>
            <textarea
              id="report-sentence"
              name="sentence"
              rows={3}
              maxLength={MAX_SENTENCE_LENGTH}
              aria-describedby="report-sentence-hint"
              placeholder={
                kind === "lost"
                  ? "Example: I lost my blue bottle at the cafeteria today"
                  : "Example: I found a black wallet at the library yesterday"
              }
              value={sentence}
              onChange={(e) => set({ sentence: e.target.value })}
              onKeyDown={handleSentenceKeyDown}
              readOnly={aiPending}
            />
            <div className="row between">
              <div className={photo ? "thumb" : "contents"}>
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="Selected photo preview" />
                )}
                {/* The same photo as in the details below. One button for both, so the focus stays on it. */}
                <Button
                  id="report-photo-too"
                  variant="secondary"
                  size="sm"
                  aria-describedby={photoError ? "report-photo-too-error" : undefined}
                  onClick={() => (photo ? addPhoto(null) : photoInput()?.click())}
                >
                  {photo ? (
                    "Remove photo"
                  ) : (
                    <>
                      <Icon name="camera" size={22} />
                      Add a photo
                    </>
                  )}
                </Button>
              </div>
              <Button
                size="sm"
                pending={aiPending || photoBusy}
                pendingLabel={photoBusy ? "Preparing photo…" : "Filling form…"}
                onClick={triggerAiFill}
              >
                Fill form with AI
              </Button>
              {photoError && (
                <p id="report-photo-too-error" className="err basis-full">
                  <Icon name="error" size={18} />
                  {photoError}
                </p>
              )}
            </div>
          </div>
          <p id="report-sentence-hint" className="hint">
            Type a sentence, add a photo, or both. Press Enter to fill the form, or Shift+Enter for a new line.{" "}
            {sentence.length} / {MAX_SENTENCE_LENGTH} characters.
          </p>
          <p className="hint">
            An AI service reads the sentence and the photo.{" "}
            <Link href="/privacy" target="_blank" className="relative py-3">
              Who sees my photo?<span className="sr"> (opens in a new tab)</span>
            </Link>
          </p>
          {aiPending && (
            <p role="status" className="busy">
              Reading your {source || "description"}, and filling in the fields…
            </p>
          )}

          <div id="report-ai-result" tabIndex={-1} className="rf-notes outline-none">
            {aiError && (
              <Alert variant="error">
                <p>{aiError}</p>
              </Alert>
            )}
          </div>
        </Card>
      )}

      {/* The space above comes from the panel before it. */}
      <Card as="section" className="mt-0">
        <p role="status" className="sr">
          {undone ? "Undone. The form is as it was before the fill." : ""}
        </p>
        <div id="report-ai-notices" tabIndex={-1} className="rf-notes rf-card-notes outline-none">
          {filled && (
            <Alert variant="success">
              <p>Form filled from your {filled.from}. Please check every field before submitting.</p>
              <Button variant="secondary" size="sm" onClick={() => undoFill(filled)}>
                Undo
              </Button>
            </Alert>
          )}
          {aiNotes.map((note) => (
            <Alert key={note}>
              <p>{note}</p>
            </Alert>
          ))}
        </div>
        <h2>{kind === null ? "Item details" : kind === "found" ? "Found item details" : "Lost item details"}</h2>
        <p className="mut">
          {edit
            ? "Nothing changes until you press Save changes."
            : "You can fill in or edit every field by hand. Nothing is sent until you press submit."}
        </p>
        {edit && <input type="hidden" name="kind" value={edit.values.kind} />}

        <div id="report-form-error" tabIndex={-1} className="outline-none">
          {formError && (
            <Alert variant="error" className="mb-5">
              <p>{formError}</p>
            </Alert>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5">
          <div className="two">
            <div>
              <Select
                key={`category-${fillRounds.category ?? 0}`}
                id="report-category"
                name="category"
                label="Category"
                placeholder="Choose a category"
                value={category}
                onChange={(next) => {
                  set({ category: next as Category });
                  clearFieldError("category");
                  clearFieldError("item_name");
                }}
                error={fieldErrors.category}
                missing="Choose a category. If none fits, choose Other."
                required
                options={CATEGORIES.map((cat) => ({ value: cat, label: formatCategory(cat) }))}
              />
              {category === "other" && (
                <Field
                  key={`itemName-${fillRounds.itemName ?? 0}`}
                  id="report-item_name"
                  name="item_name"
                  label="What is it?"
                  hint={`For example: laptop charger. Up to ${MAX_NAME} letters.`}
                  missing="Type its name, for example: laptop charger."
                  className="rf-name"
                  required
                  maxLength={MAX_NAME}
                  autoComplete="off"
                  value={itemName}
                  onChange={(e) => {
                    set({ itemName: e.target.value });
                    clearFieldError("item_name");
                  }}
                  error={fieldErrors.item_name}
                />
              )}
            </div>

            <DateField
              key={`date-${fillRounds.date ?? 0}`}
              id="report-date"
              name="date"
              label={kind === null ? "Date lost or found" : kind === "found" ? "Date found" : "Date lost"}
              hint={noDay ? NO_DAY : undefined}
              min={FIRST_VALID_DATE}
              max={today}
              required
              value={date}
              onChange={(next) => {
                set({ date: next, dateChosen: true });
                setNoDay(false);
                clearFieldError("date");
              }}
              error={fieldErrors.date}
            />
          </div>

          <div>
            <div aria-live="polite">
              {hint && (
                <Alert variant="photo" title={hint.title} className="mt-0 mb-5">
                  <p>{hint.text}</p>
                </Alert>
              )}
            </div>
            {photoThere && !photo && (
              <div className="rf-now">
                <ItemPhoto {...edit.photo} alt={`Your photo: ${edit.title}`} category={edit.values.category} />
                <p className="hint">This photo stays until you choose another one.</p>
              </div>
            )}
            <PhotoInput
              id="report-photo"
              name="photo"
              label={photoThere ? "Change the photo (optional)" : "Add a photo (optional)"}
              hint={photoUse(kind)}
              removeLabel={photoThere ? "Keep the old photo" : undefined}
              error={fieldErrors.photo}
              initialFile={draft?.photo}
              onPreview={setPhoto}
              onChange={(file) => {
                hold({ photo: file });
                clearFieldError("photo");
                setAiError(null);
              }}
              onProblem={setPhotoProblem}
              onBusy={setPhotoBusy}
            />
            {photoThere && (
              <p role="status" className="hint mt-1.5 empty:mt-0">
                {photo && "When you save, the old photo is erased."}
              </p>
            )}
          </div>

          <div>
            <ColourPicker
              key={`colours-${fillRounds.colours ?? 0}`}
              id="report-colours"
              value={colours}
              onChange={(next) => {
                set({ colours: next });
                clearFieldError("colours");
              }}
              defaultTyped={held.current.colourTyped}
              onTyped={(colourTyped) => hold({ colourTyped })}
              max={MAX_COLOURS}
              error={fieldErrors.colours}
            />
          </div>

          <div className="two">
            <PlaceField
              key={`place-${fillRounds.place ?? 0}`}
              label={
                kind === null
                  ? "Where was it lost or found?"
                  : kind === "found"
                    ? "Where did you find it?"
                    : "Where did you lose it?"
              }
              missing={missingPlace(kind)}
              value={place}
              onChange={(next, picked) => {
                if (next === place) return;
                set({ place: next, placeChosen: true, ...(picked && { room: "" }) });
                clearFieldError("place");
              }}
              error={fieldErrors.place}
            />

            {asksRoom(place) && (
              <Field
                key={`room-${fillRounds.room ?? 0}`}
                id="report-room"
                name="room"
                label={needsRoom(place) ? "Room or spot" : "Room or spot (optional)"}
                required={needsRoom(place)}
                missing='Add the room or spot, for example "3-12" or "Level 1, near the lift".'
                hint="For example: Level 1, near the lift."
                autoComplete="off"
                maxLength={MAX_PLACE}
                value={room}
                onChange={(e) => {
                  set({ room: e.target.value, placeChosen: true });
                  clearFieldError("room");
                }}
                error={fieldErrors.room}
              />
            )}
          </div>

          <Field
            key={`brand-${fillRounds.brand ?? 0}`}
            id="report-brand"
            name="brand"
            label="Brand (optional)"
            hint="Up to 60 characters."
            className="half"
            maxLength={60}
            value={brand}
            onChange={(e) => set({ brand: e.target.value })}
            error={fieldErrors.brand}
          />

          <Field
            key={`description-${fillRounds.description ?? 0}`}
            as="textarea"
            id="report-description"
            name="description"
            label="Description (optional)"
            hint={`Avoid personal details like IC numbers, phone numbers, or cash amounts. ${description.length}\u00a0/\u00a0500\u00a0characters.`}
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => set({ description: e.target.value })}
            error={fieldErrors.description}
          />

          {children?.({ category, itemName, errors: fieldErrors })}

          <div className="row">
            <Button type="submit" pending={submitPending} pendingLabel={edit ? "Saving…" : "Submitting report…"}>
              {submitLabel ?? (edit ? "Save changes" : kind === null ? "Submit report" : kind === "found" ? "Submit found report" : "Submit lost report")}
            </Button>
            {edit && (
              <Button href={edit.back} variant="secondary">
                Cancel
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Dialog
        open={similarTo !== null}
        onClose={() => setSimilarTo(null)}
        title="You already reported this. Send it anyway?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setSimilarTo(null)}>
              Do not send
            </Button>
            <Button onClick={() => send(true)}>Send it anyway</Button>
          </>
        }
      >
        <p>
          Your report <b>{similarTo}</b> looks like the same item. Send this one only when it is another item.
        </p>
      </Dialog>
    </form>
  );
}
