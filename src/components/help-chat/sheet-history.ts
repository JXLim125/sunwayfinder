// The open phone sheet has a history entry of its own, so browser Back closes it first.
const KEY = "__sfHelpSheet";
let close: (() => void) | null = null; // set while the sheet is open
let stepping = false; // our own history.back() has not arrived yet

const onEntry = () => history.state?.[KEY] === true;
const push = () => {
  if (!onEntry()) history.pushState({ ...history.state, [KEY]: true }, ""); // the keys of Next.js go along
};

export const sheetIsOpen = () => close !== null;

export function enterSheet(onBack: () => void) {
  close = onBack;
  if (!stepping) push();
}

/** Also for an entry that a reload left behind. After a link there is nothing to leave: go() took the entry. */
export function leaveSheet() {
  close = null;
  if (stepping || !onEntry()) return;
  stepping = true;
  history.back();
}

if (typeof window !== "undefined")
  addEventListener("popstate", () => {
    if (stepping) {
      stepping = false;
      if (close) push(); // opened again meanwhile
    } else if (!close) leaveSheet(); // Forward onto an old entry
    else if (!onEntry()) {
      const back = close;
      close = null;
      back();
    }
  });
