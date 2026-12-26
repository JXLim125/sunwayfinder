"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { calmClose, focusAndGlide } from "@/app/(public)/glide";
import { CategoryIcon } from "@/components/category-icon";
import { Icon } from "@/components/icon";
import { OneLine } from "@/components/one-line";
import { useOrigin } from "@/components/staff-back";
import { PhotoInput } from "@/components/photo-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { Select } from "@/components/ui/select";
import { formatCategory, formatDate } from "@/lib/format";
import { BLURRED, CATEGORIES } from "@/lib/types";
import { formatMoney } from "../../dates";
import { Fold } from "../../fold";
import { DeleteDialog, type DeleteTarget } from "../../delete-dialog";
import {
  answerRequestAction,
  checkPhotoAction,
  correctCashAction,
  correctCategoryAction,
  decidePhotoAction,
  editItemAction,
  moveItemAction,
  receiveItemAction,
  recordClaimAction,
  setItemPhotoAction,
  showOriginalAction,
  undoAnswerAction,
  undoClaimAction,
  undoReceiveAction,
} from "./actions";
import { ClaimForm } from "./claim-form";
import { EditForm, type ItemFacts } from "./edit-form";
import { resolveItemBack } from "./item-back";
import { ItemPicture, type PhotoFacts } from "./item-photos";
import { categoryChangeMakesDetailsPublic, claimQuestion, NAME_MISSING, needsCash, needsCheck, nextStep, photoMark, receiveFocus, undoGiveBackConfirmText, undoReceiveBlock } from "./item-rules";
import type { Person, ShelfSnapshot } from "./logic";
import { PersonId, RequestList, type RequestView } from "./request-list";
import { Steps } from "./steps";

/** The one person the item waits for: security said yes to the request, or found it for a lost report. */
export interface Kept extends Person {
  request: RequestView | null;
  report: { id: string; refNo: string } | null;
}

export interface ItemActionsPanelProps {
  item: ItemFacts & PhotoFacts & { boxId: number | null; slotId: number | null };
  shelf: ShelfSnapshot;
  boxes: Array<{ id: number; label: string }>;
  /** The covered copy: the one that everybody sees, or the one that staff hid. */
  coveredUrl: string | null;
  latestCashAmount: number | null;
  /** It must have a cash entry and has none. */
  cashMissing: boolean;
  /** Days on the shelf. Null when it is not on the shelf. */
  days: number | null;
  /** The label of the slot or box it is in. */
  place: string;
  moveCount: number;
  /** Open requests: "This is mine". */
  requests: RequestView[];
  /** Requests that staff answered with "Not theirs", and that can be opened again. */
  declined: RequestView[];
  /** True when the item was moved since its latest receive (excluding an undone give back that returned to the same place). */
  movedSince: boolean;
  /** True when the recorded claim has a claim photo that will be erased on undo. */
  hasClaimPhoto?: boolean;
  kept: Kept | null;
  /** Lost reports that this item may belong to. */
  likely: { id: string; refNo: string; title: string; lostPlace: string; lostOn: string }[];
  today: string;
  /** Opened with "Correct item": the cursor starts in the slot field of the receive. */
  focusReceive?: boolean;
  /** These come from the server and only get their place here. */
  facts: ReactNode;
  cashList: ReactNode;
  history: ReactNode;
  claim: ReactNode;
}

type Step =
  | "receive" | "newPhoto" | "photo" | "check" | "move" | "category" | "cash" | "claim" | "edit" | "undo" | "unreceive"
  | `answer-${string}` | `reopen-${string}`;
type StepResult = { ok: true; message: string; checking?: string | null } | { ok: false; error: string };

interface Feedback {
  variant: "success" | "error";
  message: string;
}

interface Confirmation {
  title: string;
  body: ReactNode;
  button: string;
  step: Step;
  onConfirm: () => void;
  onCancel?: () => void;
}

const NO_ANSWER =
  "The answer did not arrive. Check on this page whether the change was saved, then try again.";

const LOOK_AGAIN_MS = 4000;
const MOST_LOOKS = 30; // two minutes, as long as the check may take

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

/** A turning arrow, so an undo row does not look like a way back. The shared icon set has none, so it is drawn as Icon draws. */
function UndoIcon() {
  return (
    <svg className="ic" width={22} height={22} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

function FeedbackAlert({ feedback }: { feedback: Feedback | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (feedback) focusAndGlide(ref.current);
  }, [feedback]);
  if (!feedback) return null;
  return (
    <div ref={ref} tabIndex={-1} className="mb-3.5">
      <Alert variant={feedback.variant}>{feedback.message}</Alert>
    </div>
  );
}

export function ItemActionsPanel({
  item,
  shelf: pageShelf,
  boxes,
  coveredUrl,
  latestCashAmount,
  cashMissing,
  days,
  place,
  moveCount,
  requests,
  declined,
  movedSince,
  hasClaimPhoto = false,
  kept,
  likely,
  today,
  focusReceive = false,
  facts,
  cashList,
  history,
  claim,
}: ItemActionsPanelProps) {
  const router = useRouter();
  const origin = useOrigin(`/staff/items/${item.id}`);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState<Step | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const [newerShelf, setNewerShelf] = useState<ShelfSnapshot | null>(null);
  const shelf = newerShelf ?? pageShelf;
  const isShelfFull = shelf.freeSlots.length === 0;

  const [claiming, setClaiming] = useState<"open" | "cancelled" | null>(null);
  // Null: the saved one.
  const [picked, setPicked] = useState<string | null>(null);
  const category = picked ?? item.category;
  // A new number gives the form of "Details" with the saved values.
  const [detailsForm, setDetailsForm] = useState(0);
  // A new number gives an empty photo field.
  const [photoField, setPhotoField] = useState(0);
  const [deleting, setDeleting] = useState<DeleteTarget[] | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);

  // The check runs on the server after the answer, so the page looks a few times until the photo is decided.
  const waits = needsCheck(item) && item.status !== "claimed";
  const [watch, setWatch] = useState<{ mark: string; looks: number } | null>(waits ? { mark: photoMark(item), looks: 0 } : null);
  const checking =
    watch !== null && watch.looks < MOST_LOOKS && (item.photoStatus === "pending" || watch.mark === photoMark(item));

  useEffect(() => {
    if (!checking) return;
    const timer = setInterval(() => {
      setWatch((now) => now && { ...now, looks: now.looks + 1 });
      router.refresh();
    }, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [checking, router]);

  // A photo that is still blurred gets another try when staff open the item. Once for each visit.
  const firstLook = useRef(waits);
  useEffect(() => {
    if (!firstLook.current) return;
    firstLook.current = false;
    checkPhotoAction(item.id).then(
      (result) => {
        setWatch(result.ok && result.checking ? { mark: result.checking, looks: 0 } : null);
        router.refresh(); // the blurred copy is there now
      },
      () => setWatch(null) // staff can press "Check again"
    );
  }, [item.id, router]);

  // Once, when the page opens. preventScroll: the page stays where it is.
  const focusField = useRef(receiveFocus({ status: item.status, asked: focusReceive, shelfFull: isShelfFull }));
  useEffect(() => {
    if (focusField.current) document.getElementById(focusField.current)?.focus({ preventScroll: true });
    focusField.current = null;
  }, []);

  // After "Cancel" on the claim form, focus returns to the button that opened it without jumping.
  useEffect(() => {
    if (claiming === "cancelled") focusAndGlide(document.getElementById("open-claim"));
  }, [claiming]);

  const busy = pending !== null;
  const asksName = category === "other" && item.category !== "other";
  const hasCash = latestCashAmount !== null;
  const otherBoxes = boxes.filter((box) => box.id !== item.boxId);
  const boxLabel = (id: string) => boxes.find((box) => String(box.id) === id)?.label ?? "the box";

  /** Runs one step. It always ends with a message and with the newest state from the server. */
  async function run<R extends StepResult>(step: Step, action: () => Promise<R>): Promise<R | null> {
    setPending(step);
    setFeedback(null);
    try {
      const result = await action();
      setFeedback(result.ok ? { variant: "success", message: result.message } : { variant: "error", message: result.error });
      if (result.ok && result.checking) setWatch({ mark: result.checking, looks: 0 });
      return result;
    } catch {
      setFeedback({ variant: "error", message: NO_ANSWER });
      return null;
    } finally {
      setPending(null);
      setConfirmation(null);
      router.refresh();
    }
  }

  /** Null when a field is not right yet. That field then says why. */
  function readForm(event: FormEvent<HTMLFormElement>): FormData | null {
    event.preventDefault();
    if (!event.currentTarget.checkValidity()) return null;
    return withItem(new FormData(event.currentTarget));
  }
  function withItem(data: FormData): FormData {
    data.set("itemId", item.id);
    return data;
  }
  function formOf(fields: Record<string, string>): FormData {
    const data = withItem(new FormData());
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  }

  function onReceive(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    const oldest = isShelfFull ? shelf.oldestItem : null;
    if (oldest) data.set("slot", String(oldest.slot_id));
    const receive = async () => {
      const result = await run("receive", () => receiveItemAction(data));
      if (result?.ok) setNewerShelf(null);
      else if (result?.shelf) setNewerShelf(result.shelf);
    };
    if (!oldest) return void receive();
    setConfirmation({
      title: "Move one, receive one",
      step: "receive",
      button: "Confirm both steps",
      body: (
        <p>
          <b>
            <OneLine>
              {oldest.ref_no} ({oldest.title})
            </OneLine>
          </b>{" "}
          moves from <b className="code">{oldest.slot_label}</b> to <b>{boxLabel(text(data, "evictToBox"))}</b>. <b className="code">{item.refNo}</b>{" "}
          goes into slot <b className="code">{oldest.slot_label}</b>.
        </p>
      ),
      onConfirm: () => void receive(),
    });
  }

  function onKeep(request: RequestView) {
    void run(`answer-${request.id}`, () =>
      answerRequestAction(formOf({ requestId: request.id, answer: "ready", seen: "open", phone: request.phone ?? "" }))
    );
  }

  function onDecline(request: RequestView, seen: "open" | "ready") {
    const step: Step = `answer-${request.id}`;
    setConfirmation({
      title: `Not the item of ${request.name}?`,
      step,
      button: "Not theirs",
      body: (
        <p>
          <OneLine>
            {request.phone
              ? `${request.name} is a visitor and sees no notice. You can phone ${request.phone}. The item stays here.`
              : `${request.name} sees a notice that ${item.refNo} is not theirs. The item stays here.`}
          </OneLine>
        </p>
      ),
      onConfirm: () =>
        void run(step, () => answerRequestAction(formOf({ requestId: request.id, answer: "declined", seen, phone: request.phone ?? "" }))),
    });
  }

  function onClaim(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    ask(data, kept);
  }

  /** Before the item goes. When it is kept for another person, that is the question. */
  function ask(data: FormData, keptFor: Person | null) {
    const { another, title, button } = claimQuestion(item.refNo, { name: text(data, "name"), loginId: text(data, "loginId") }, keptFor);
    setConfirmation({
      title,
      step: "claim",
      button,
      body: (
        <>
          {another && keptFor && (
            <p>
              <b>
                {keptFor.name} ({keptFor.phone ?? keptFor.loginId})
              </b>{" "}
              {keptFor.phone
                ? "is a visitor. Is this the same person? Compare with the ID. If not, phone the visitor: there is no notice."
                : "was told to come for this item, and will see a notice that it is not theirs."}
            </p>
          )}
          <p>
            ID <b>{text(data, "loginId").toUpperCase()}</b>. The item leaves the public list, and its{" "}
            {item.slotId ? "slot" : "place"} becomes free. A mistake can be undone under &quot;Undo the give back&quot;.
          </p>
        </>
      ),
      onConfirm: async () => {
        if (another) data.set("toAnother", "on");
        const result = await run("claim", () => recordClaimAction(data));
        if (result?.ok) return setClaiming(null);
        // Another staff member kept it for somebody a moment ago.
        if (result?.keptFor) {
          setFeedback(null);
          ask(data, result.keptFor);
        }
      },
    });
  }

  function onNewPhoto(photo: File | null) {
    if (!photo) return;
    const data = withItem(new FormData());
    data.set("photo", photo);
    const emptyField = () => setPhotoField((n) => n + 1);
    const save = async () => {
      await run("newPhoto", () => setItemPhotoAction(data));
      emptyField();
    };
    if (item.photoStatus === "none") return void save();
    setConfirmation({
      title: `Replace the photo of ${item.refNo}?`,
      step: "newPhoto",
      button: "Replace photo",
      body: <p>The photo that is there now is erased and cannot come back. AI covers the new one.</p>,
      onConfirm: () => void save(),
      onCancel: emptyField,
    });
  }

  function onMove(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    const [kind, id] = text(data, "to").split(":");
    const slot = shelf.freeSlots.find((free) => String(free.id) === id)?.label;
    const target = kind === "box" ? boxLabel(id) : `slot ${slot}`;
    setConfirmation({
      title: `Move ${item.refNo} to ${target}?`,
      step: "move",
      button: `Move to ${target}`,
      body: (
        <p>
          It leaves <b className="code">{place}</b>
          {item.slotId ? ", and that slot becomes free." : "."}
        </p>
      ),
      onConfirm: () => void run("move", () => moveItemAction(data)),
    });
  }

  function onCategory(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    const next = text(data, "category");
    const save = () => void run("category", () => correctCategoryAction(data));
    if (!categoryChangeMakesDetailsPublic(item, next)) return save();
    setConfirmation({
      title: "Show brand and description to the public?",
      step: "category",
      button: `Change to ${formatCategory(next)}`,
      body: (
        <>
          <p>
            Only security compares these now. With the category {formatCategory(next)}, everyone can read them:
          </p>
          <ul className="mt-2.5 list-disc pl-5 wrap-anywhere">
            <li>Brand: {item.brand || "Not recorded"}</li>
            <li>Description: {item.description || "Not recorded"}</li>
          </ul>
        </>
      ),
      onConfirm: save,
    });
  }

  async function onCash(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = readForm(event);
    if (!data) return;
    const result = await run("cash", () => correctCashAction(data));
    if (result?.ok) form.reset();
  }

  function onUndo(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    setConfirmation({
      title: `Undo the give back of ${item.refNo}?`,
      step: "undo",
      button: "Undo the give back",
      body: <p>{undoGiveBackConfirmText(hasClaimPhoto)}</p>,
      onConfirm: () => void run("undo", () => undoClaimAction(data)),
    });
  }

  function onUnreceive(event: FormEvent<HTMLFormElement>) {
    const data = readForm(event);
    if (!data) return;
    setConfirmation({
      title: `Undo the receive of ${item.refNo}?`,
      step: "unreceive",
      button: "Undo the receive",
      body: (
        <p>
          <b className="code">{place}</b> becomes free and the item leaves the public list. It waits for security again.
          {hasCash && " The cash entries stay, and a new line says that the receive was undone."}
        </p>
      ),
      onConfirm: () => void run("unreceive", () => undoReceiveAction(data)),
    });
  }

  function onReopen(request: RequestView) {
    void run(`reopen-${request.id}`, () => undoAnswerAction(formOf({ requestId: request.id, phone: request.phone ?? "" })));
  }

  // The page is not loaded again here: it would be "not found" before staff read the message.
  if (deleted) {
    const back = resolveItemBack({ href: origin.link.href, label: origin.label }, focusReceive);
    const link = back.href === origin.link.href ? origin.link : { href: back.href, scroll: false };
    return (
      <div>
        <FeedbackAlert feedback={{ variant: "success", message: deleted }} />
        <Button {...link}>Back to {back.label}</Button>
      </div>
    );
  }

  const next = nextStep({ status: item.status, asked: requests.length, kept: kept !== null });
  const unreceiveBlock = undoReceiveBlock({ status: item.status, movedSince, asked: requests.length, kept: kept !== null });
  // Each Reason box has its own id: the label of one must not point at another.
  const reasonField = (id: string, missing: string) => (
    <Field label="Reason" id={id} name="reason" required missing={missing} maxLength={200} autoComplete="off" />
  );
  const answering = pending?.startsWith("answer-") ? pending.slice("answer-".length) : null;
  const boxOptions = boxes.map((box) => ({ value: String(box.id), label: box.label }));
  const isWaiting = days !== null && days >= 30;

  const claimButton = (label: string, variant: "primary" | "secondary" | "plain") => (
    <Button
      id="open-claim"
      variant={variant}
      disabled={busy}
      onClick={() => setClaiming("open")}
    >
      {label}
    </Button>
  );

  const receivePanel = () => (
    <section className="panel do">
      <h2>Receive this item</h2>
      <form onSubmit={onReceive} noValidate>
        <div className="two">
          {needsCash(item) && (
            <NumberField
              label="Cash counted (RM)"
              hint="Type 0 if there is none."
              name="cash"
              decimals={2}
              min={0}
              max={99999999.99}
              placeholder="0.00"
              required
              missing="Enter the cash. Type 0 if it is empty."
            />
          )}
          {!isShelfFull && (
            <Select
              // The first free slot is chosen again when the free slots change.
              key={shelf.freeSlots.map((slot) => slot.id).join()}
              label="Shelf slot"
              name="slot"
              options={shelf.freeSlots.map((slot) => ({ value: String(slot.id), label: slot.label }))}
            />
          )}
        </div>
        {isShelfFull &&
          (shelf.oldestItem ? (
            <div className="shelf-full">
              <h3>
                <Icon name="error" size={22} />
                The shelf is full
              </h3>
              <p>
                The oldest item is <b className="code">{shelf.oldestItem.ref_no}</b>, {shelf.oldestItem.title}, in slot{" "}
                <b className="code">{shelf.oldestItem.slot_label}</b>. It moves to a box, and{" "}
                <span className="code">{item.refNo}</span> takes its slot.
              </p>
              <Select
                label={`Move ${shelf.oldestItem.ref_no} to box`}
                name="evictToBox"
                required
                missing="There is no box. Ask an admin."
                options={boxOptions}
              />
            </div>
          ) : (
            <Alert variant="error">The shelf has no slots. Ask an admin to check the shelf size.</Alert>
          ))}
        <Button
          type="submit"
          pending={pending === "receive"}
          pendingLabel="Receiving…"
          disabled={busy || (isShelfFull && !shelf.oldestItem)}
        >
          {isShelfFull ? "Review and receive" : "Receive item"}
        </Button>
      </form>
    </section>
  );

  const requestsPanel = () => (
    <section className="panel do">
      <h2>{requests.length === 1 ? "Someone says it is theirs" : `${requests.length} people say it is theirs`}</h2>
      <p className="mut">
        {requests.length === 1
          ? requests[0].phone
            ? "Does this fit the item? Then keep it, and phone the visitor to come."
            : "Does this fit the item? Then the person is told to come."
          : `Whose words fit the item? Keep it for one, and that person is told to come.${
              requests.some((request) => request.phone) ? " Phone a visitor yourself." : ""
            }`}
      </p>
      <RequestList
        requests={requests}
        pending={answering}
        busy={busy}
        onKeep={onKeep}
        onDecline={(request) => onDecline(request, "open")}
      />
      {claimButton("Somebody is here for it now", "plain")}
    </section>
  );

  const keptPanel = (person: Kept) => (
    <section className="panel do">
      <h2>Kept for {person.name}</h2>
      <p className="mut">
        {person.phone ? (
          <>
            <PersonId person={person} /> Phone this person to come, and look at the ID.
          </>
        ) : (
          <OneLine>
            ID {person.loginId}. {person.report && `It was found for the lost report ${person.report.refNo}. `}This person
            was told to come.
          </OneLine>
        )}
      </p>
      {person.request && <blockquote className="mt">{person.request.proof}</blockquote>}
      <div className="row mt">
        {claimButton(`Give it to ${person.name}`, "primary")}
        {person.request ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => onDecline(person.request!, "ready")}>
              Not theirs
            </Button>
            <Button
              variant="plain"
              disabled={busy}
              pending={pending === `reopen-${person.request.id}`}
              pendingLabel="Saving…"
              onClick={() => onReopen(person.request!)}
            >
              Undo keep
            </Button>
          </>
        ) : (
          person.report && (
            <Button variant="secondary" href={`/staff/lost/${person.report.id}`}>
              Open {person.report.refNo}
            </Button>
          )
        )}
      </div>
      {requests.length > 0 && (
        <div className="also">
          <h3>Also asked for</h3>
          <RequestList
            requests={requests}
            pending={answering}
            busy={busy}
            onDecline={(request) => onDecline(request, "open")}
          />
        </div>
      )}
    </section>
  );

  const ownerPanel = () => (
    <section className="panel do">
      <h2>Waiting for its owner</h2>
      <p className="mut">When someone comes for it, let them describe it first. Then record who takes it.</p>
      <div className="row mt">{claimButton("Record a claim", "primary")}</div>
    </section>
  );

  function nextPanel() {
    if (next === "done") return claim;
    if (next === "receive") return receivePanel();
    if (claiming === "open") {
      return (
        <ClaimForm
          kept={kept}
          pending={pending === "claim"}
          busy={busy}
          onClaim={onClaim}
          onCancel={() =>
            calmClose(() => {
              setClaiming("cancelled");
              setFeedback(null);
            })
          }
        />
      );
    }
    if (next === "kept" && kept) return keptPanel(kept);
    return next === "requests" ? requestsPanel() : ownerPanel();
  }

  const photoValue = checking ? "Being covered" : { none: "None", approved: item.photoNote === BLURRED ? "Blurred" : item.photoBoxes ? "Covered" : "Shown, nothing to cover", pending: "Not checked yet", hidden: item.photoBy === "staff" ? "Hidden by staff" : "Not checked yet" }[
    item.photoStatus
  ];
  const hiddenByStaff = item.photoStatus === "hidden" && item.photoBy === "staff";
  const decide = (decision: "approved" | "hidden") => () =>
    void run("photo", () => decidePhotoAction(formOf({ decision, redacted_path: item.redactedPath ?? "" })));
  const photoRow = (
    <div>
      {hiddenByStaff && coveredUrl && (
        <figure className="cp">
          <figcaption>The covered photo</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coveredUrl} alt={`Covered photo of ${item.refNo}`} />
        </figure>
      )}
      <p className="mut">
        {item.photoStatus === "none"
          ? "A photo helps the owner to recognise it. AI covers what is private before anyone else sees it."
          : "AI covers what is private by itself. You can hide or replace the photo, but you never have to."}
      </p>
      <div className="row mt">
        <PhotoInput
          key={photoField}
          id="item-photo"
          name="photo"
          label={item.photoStatus === "none" ? "Add a photo" : "Replace the photo"}
          capture="environment"
          compact
          disabled={busy}
          onChange={onNewPhoto}
        />
        {hiddenByStaff && coveredUrl && (
          <Button variant="secondary" disabled={busy} pending={pending === "photo"} pendingLabel="Saving…" onClick={decide("approved")}>
            Show it again
          </Button>
        )}
        {(item.photoStatus === "approved" || item.photoStatus === "pending") && (
          <Button variant="secondary" disabled={busy} pending={pending === "photo"} pendingLabel="Saving…" onClick={decide("hidden")}>
            Hide the photo
          </Button>
        )}
        {waits && (
          <Button
            variant="secondary"
            disabled={busy}
            pending={checking || pending === "check"}
            pendingLabel="Checking…"
            onClick={() => void run("check", () => checkPhotoAction(item.id))}
          >
            Check again
          </Button>
        )}
        {pending === "newPhoto" && <span role="status">Saving the photo…</span>}
      </div>
    </div>
  );

  const places = [
    ...pageShelf.freeSlots.map((slot) => ({ value: `slot:${slot.id}`, label: `Slot ${slot.label}` })),
    ...otherBoxes.map((box) => ({ value: `box:${box.id}`, label: box.label })),
  ];

  return (
    <>
      <Steps status={item.status} />

      {/* Before the message: a closing dialog gives the focus back, and then the message takes it. */}
      <Dialog
        open={confirmation !== null}
        onClose={() => {
          if (busy) return;
          confirmation?.onCancel?.();
          setConfirmation(null);
        }}
        title={confirmation?.title ?? ""}
        actions={
          confirmation && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  confirmation.onCancel?.();
                  setConfirmation(null);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button onClick={confirmation.onConfirm} pending={pending === confirmation.step} pendingLabel="Saving…">
                {confirmation.button}
              </Button>
            </>
          )
        }
      >
        {confirmation?.body}
      </Dialog>

      <div className="itg">
        <div className="next">
          <FeedbackAlert feedback={feedback} />
          {cashMissing && (
            <Alert title="Cash is not counted yet">Count it and record it under &quot;Cash&quot;, or 0 if there is none.</Alert>
          )}
          {isWaiting && next === "claim" && (
            <Alert title={`${days} days on the shelf`}>
              {days >= 90
                ? "Nobody came for it. Donate or dispose of it, then delete it below."
                : 'Move it to a box under "Slot or box" to free the slot.'}
            </Alert>
          )}
          {nextPanel()}
        </div>

        <section className="about" aria-label="About this item">
          <h2>About this item</h2>
          <ItemPicture item={item} coveredUrl={item.photoStatus === "approved" ? coveredUrl : null} checking={checking} showOriginal={showOriginalAction} />
          {facts}
        </section>

        <section className="folds" aria-labelledby="h-change">
          <h2 id="h-change">More</h2>

          {next === "claim" && likely.length > 0 && (
            <Fold icon={<Icon name="lost" size={22} />} title="Lost reports that may fit" value={String(likely.length)}>
              <ul className="rs">
                {likely.map((report) => (
                  <li key={report.id}>
                    <Link className="r" href={`/staff/lost/${report.id}?ref=${item.refNo}`}>
                      <span>
                        <strong>{report.title}</strong>
                        <span>
                          <OneLine>
                            {report.refNo}, lost at {report.lostPlace}, {formatDate(report.lostOn)}
                          </OneLine>
                        </span>
                      </span>
                      <Icon name="next" size={20} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Fold>
          )}

          {item.status === "stored" && places.length > 0 && (
            <Fold icon={<Icon name="box" size={22} />} title="Slot or box" value={place} open={isWaiting && next === "claim"}>
              <div>
                <form onSubmit={onMove} noValidate className="line-form">
                  <Select
                    // The list is new after a move.
                    key={places.map(({ value }) => value).join()}
                    label="Move to"
                    name="to"
                    options={places}
                    defaultValue={isWaiting && otherBoxes[0] ? `box:${otherBoxes[0].id}` : undefined}
                  />
                  <Button type="submit" variant="secondary" disabled={busy}>
                    Move
                  </Button>
                </form>
              </div>
            </Fold>
          )}

          {item.status !== "claimed" && (
            <Fold
              icon={<Icon name="list" size={22} />}
              title="Details"
              value="Change"
              // Not while it is being saved: if that fails, the text is still needed.
              onClosed={() => !busy && setDetailsForm((n) => n + 1)}
            >
              <div>
                <EditForm
                  // The saved details become the ones to compare with.
                  key={JSON.stringify([detailsForm, item.itemName, item.colours, item.brand, item.description, item.foundPlace, item.foundOn])}
                  item={item}
                  today={today}
                  pending={pending === "edit"}
                  busy={busy}
                  onSave={(data) => void run("edit", () => editItemAction(withItem(data)))}
                />
              </div>
            </Fold>
          )}

          {item.status !== "claimed" && (
            <Fold icon={<Icon name="camera" size={22} />} title="Photo" value={photoValue}>
              {photoRow}
            </Fold>
          )}

          {item.status !== "claimed" && (
            <Fold
              icon={<CategoryIcon category={item.category} size={22} />}
              title="Category"
              value={formatCategory(item.category)}
              onClosed={() => setPicked(null)}
            >
              <div>
                <form onSubmit={onCategory} noValidate className={asksName ? undefined : "line-form"}>
                  <Select
                    label="Category"
                    name="category"
                    value={category}
                    onChange={setPicked}
                    options={CATEGORIES.map((name) => ({ value: name, label: formatCategory(name) }))}
                  />
                  {asksName && (
                    <Field
                      label="What is it?"
                      id="field-category-what"
                      name="item_name"
                      defaultValue={item.itemName ?? ""}
                      hint="For example: laptop charger. Up to 40 letters."
                      maxLength={40}
                      required
                      pattern=".*\S.*" // not only spaces
                      missing={NAME_MISSING}
                      wrong={NAME_MISSING}
                      autoComplete="off"
                    />
                  )}
                  <Button
                    type="submit"
                    variant="secondary"
                    pending={pending === "category"}
                    pendingLabel="Saving…"
                    disabled={busy || category === item.category}
                  >
                    Update category
                  </Button>
                </form>
              </div>
            </Fold>
          )}

          {((item.status === "stored" && needsCash(item)) || hasCash) && (
            <Fold
              icon={<Icon name="cash" size={22} />}
              title="Cash"
              value={hasCash ? formatMoney(latestCashAmount) : "Not counted"}
              open={cashMissing}
            >
              <div>
                {cashList}
                {item.status === "stored" && (
                  <form onSubmit={onCash} noValidate>
                    {hasCash && <p className="mut">This adds a new entry. Earlier entries stay.</p>}
                    <div className="two">
                      <NumberField
                        label={hasCash ? "New amount (RM)" : "Cash counted (RM)"}
                        name="amount"
                        decimals={2}
                        min={0}
                        max={99999999.99}
                        placeholder="0.00"
                        required
                        missing="Enter the cash. Type 0 if there is none."
                      />
                      <Field
                        label="Reason"
                        id="field-cash-reason"
                        name="reason"
                        required
                        missing="Say why the amount changes."
                        maxLength={200}
                        autoComplete="off"
                        defaultValue={hasCash ? "" : "Counted after it was received"}
                        placeholder="Recounted with supervisor…"
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="secondary"
                      pending={pending === "cash"}
                      pendingLabel="Saving…"
                      disabled={busy}
                    >
                      {hasCash ? "Record cash correction" : "Record the count"}
                    </Button>
                  </form>
                )}
              </div>
            </Fold>
          )}

          {item.status === "stored" && declined.length > 0 && (
            <Fold icon={<UndoIcon />} title="Told not theirs" value={String(declined.length)}>
              <div className="asks">
                {declined.map((request) => (
                  <article key={request.id} aria-label={request.name}>
                    <blockquote>{request.proof}</blockquote>
                    <p>
                      <b>{request.name}</b> <PersonId person={request} />
                    </p>
                    <div className="row">
                      <Button
                        variant="secondary"
                        disabled={busy}
                        pending={pending === `reopen-${request.id}`}
                        pendingLabel="Saving…"
                        aria-label={`Undo “Not theirs” for ${request.name}`}
                        onClick={() => onReopen(request)}
                      >
                        Undo
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </Fold>
          )}

          {item.status === "stored" && (
            <Fold icon={<UndoIcon />} title="Undo the receive" value={unreceiveBlock ? "Not possible" : "For a mistake"}>
              <div>
                {unreceiveBlock ? (
                  <p className="mut">{unreceiveBlock}</p>
                ) : (
                  <form onSubmit={onUnreceive} noValidate>
                    <p className="mut">For a receive by mistake, for example the wrong report. The item waits for security again.</p>
                    {reasonField("field-undo-receive-reason", "Say why the receive is wrong.")}
                    <Button type="submit" variant="secondary" pending={pending === "unreceive"} pendingLabel="Saving…" disabled={busy}>
                      Undo the receive
                    </Button>
                  </form>
                )}
              </div>
            </Fold>
          )}

          {item.status === "claimed" && (
            <Fold icon={<UndoIcon />} title="Undo the give back" value="For a mistake">
              <div>
                <form onSubmit={onUndo} noValidate>
                  <p className="mut">
                    For a mistake. The item goes back to its slot or a free one
                    {hasClaimPhoto ? ", and the claim photo is erased." : "."}
                  </p>
                  {reasonField("field-undo-claim-reason", "Say why the give back is wrong.")}
                  <Button type="submit" variant="secondary" pending={pending === "undo"} pendingLabel="Saving…" disabled={busy}>
                    Undo the give back
                  </Button>
                </form>
              </div>
            </Fold>
          )}

          {item.status !== "reported" && (
            <Fold
              icon={<Icon name="clock" size={22} />}
              title="History"
              value={`${moveCount} ${moveCount === 1 ? "move" : "moves"}`}
            >
              <div>{history}</div>
            </Fold>
          )}

          <p className="delrow">
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() =>
                setDeleting([
                  {
                    id: item.id,
                    refNo: item.refNo,
                    title: item.title,
                    open: item.status !== "claimed",
                    asked: requests.length > 0 || kept !== null,
                    cash: latestCashAmount,
                  },
                ])
              }
            >
              <Icon name="bin" size={20} />
              Delete this item
            </Button>
          </p>
          <DeleteDialog
            kind="items"
            targets={deleting}
            onClose={() => setDeleting(null)}
            onDeleted={(message) => {
              setDeleting(null);
              setDeleted(message);
            }}
          />
        </section>
      </div>
    </>
  );
}
