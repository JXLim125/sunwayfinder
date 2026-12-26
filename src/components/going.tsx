"use client";

import { usePathname } from "next/navigation";
import {
  Activity,
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  type ComponentType,
  type ReactNode,
} from "react";
import { sheetIsOpen } from "./help-chat/sheet-history";
import { openAtTop, wantTop } from "./to-top";

interface Target {
  href: string;
  path: string;
  /** The link, so that the shape of an item can show the photo and the name that stand beside it. */
  pressed: Element | null;
  /** Where the page stood. */
  y: number;
}

interface GoingState {
  to: Target | null;
  /** The path of the page that is there. */
  here: string | null;
  /** `top`: a new page opens at its top. False when the router is told not to scroll. */
  go: (href: string, pressed?: Element | null, top?: boolean) => void;
}

const Going = createContext<GoingState>({ to: null, here: null, go: () => {} });
/** `to` is the page that is on the way, from the press until it is there. Call `go` right before the router. */
export const useGoing = () => useContext(Going);

// Loaded after the first page, so that they cost it nothing.
let shape: ComponentType<{ path: string; pressed: Element | null }> | null = null;
const loadShapes = () => void import("./shapes-in-browser").then((file) => (shape ??= file.PublicShape), () => {});
/** For who has more pages than the public ones (more-shapes.tsx). */
export const setShape = (all: NonNullable<typeof shape>) => void (shape = all);

/**
 * Knows in the whole site which page is on the way. The router does not tell: its loading.tsx has to be loaded ahead
 * for every link, which would ask the database for pages that nobody opens, and it turns a 307 or a 404 into a 200.
 */
export function GoingProvider({ children }: { children: ReactNode }) {
  // It ends together with the transition of the router, because both start in the same event. Also when the page
  // answers with a redirect to this same page, or not at all.
  const [to, show] = useOptimistic<Target | null>(null);
  const here = usePathname();
  // After the router, which does the same in the effects of the page itself.
  useLayoutEffect(openAtTop, [here]);
  const go = useCallback(
    (href: string, pressed: Element | null = null, top = true) => {
      wantTop(top);
      const { dataset } = document.documentElement;
      dataset.went = ""; // from now on no picture plays its entrance again
      delete dataset.back;
      const url = new URL(href, location.href);
      // The new address stands there at once, so Back leaves a page that is still on the way, and not the one before it.
      // Past the router, which would take it for a finished change; it fills in the entry when the page is there. A
      // second press while the first page is on the way takes its place.
      if (url.href !== location.href) {
        History.prototype[dataset.busy === undefined && !sheetIsOpen() ? "pushState" : "replaceState"].call(history, {}, "", url);
      }
      startTransition(() => show({ href, path: url.pathname, pressed, y: window.scrollY }));
    },
    [show]
  );

  useEffect(() => {
    if (document.readyState === "complete") loadShapes();
    else addEventListener("load", loadShapes, { once: true });
    // Back shows what was there. It does not fade in like something new.
    const back = () => {
      wantTop(false);
      document.documentElement.dataset.back = "";
    };
    addEventListener("popstate", back);
    return () => {
      removeEventListener("load", loadShapes);
      removeEventListener("popstate", back);
    };
  }, []);

  // While a page is on the way. The same page with another list: the old one goes pale (globals.css).
  useEffect(() => {
    if (!to) return;
    const { dataset } = document.documentElement;
    dataset.busy = "";
    // The connection dropped while the page was on the way: the router has given up, and in Safari its shape would stay
    // for ever. The address is the new one already.
    const again = () => location.reload();
    addEventListener("online", again);
    return () => {
      delete dataset.busy;
      removeEventListener("online", again);
    };
  }, [to]);

  return <Going value={useMemo(() => ({ to, here, go }), [to, here, go])}>{children}</Going>;
}

/**
 * Shows the shape of the next page in place of this one from the press on. The menu around it stays.
 * `off`: another Swap does it.
 */
export function Swap({ children, off = false }: { children?: ReactNode; off?: boolean }) {
  const { to } = useGoing();
  const here = usePathname();
  const Shape = !off && to !== null && to.path !== here ? shape : null;
  const y = Shape ? to!.y : 0;
  // The shape has to be seen from its top, but the window may not scroll: the browser notes where this page stood when
  // the next one is there, and Back returns to that place. So the page moves down to the window.
  useLayoutEffect(() => {
    if (y === 0) return;
    document.body.style.paddingTop = `${y}px`;
    return () => void (document.body.style.paddingTop = "");
  }, [y]);
  return (
    <>
      <Activity mode={Shape ? "hidden" : "visible"}>{children}</Activity>
      {Shape && <Shape path={to!.path} pressed={to!.pressed} />}
    </>
  );
}
