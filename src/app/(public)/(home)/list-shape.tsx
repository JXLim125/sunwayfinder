import type { PublicQuery } from "../public-query";
import { GreyList } from "./grey-list";

// Without JavaScript nothing puts the list, which arrives at the end of the page, in the place of the grey one.
// So it is shown where it arrives, as the lower part of the cabinet.
// Tailwind hides [hidden] with !important in its layer "base"; only an earlier layer wins from that.
const NO_SCRIPT = `
.grey{display:none!important}
body{display:flex;flex-direction:column}
body>main{display:contents}
main>.cabinet{border-bottom:0;border-radius:var(--big) var(--big) 0 0;padding-bottom:0}
.cabinet~section{visibility:visible!important;order:2;margin-inline:auto}
body>footer{order:3}
@layer theme{body>div[hidden]:has(>.found){display:block!important}}
body>div[hidden]:has(>.found){order:1;box-sizing:border-box;width:min(100% - 16px,calc(var(--page) + 80px));margin-inline:auto;padding:0 14px 28px;background:var(--green);color:var(--on-green);border:solid var(--ink);border-width:0 3px 3px;border-radius:0 0 var(--big) var(--big)}
@media(min-width:700px){body>div[hidden]:has(>.found){width:min(100% - 32px,calc(var(--page) + 80px));padding:0 28px 28px}}
`;

/** What a new page shows until the list is there. */
export const ListShape = ({ query }: { query?: PublicQuery } = {}) => (
  <>
    <GreyList query={query} />
    <noscript>
      <style>{NO_SCRIPT}</style>
    </noscript>
  </>
);
