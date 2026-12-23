import { SECURITY_OFFICE } from "@/lib/places";
import "./member.css";

function RefToSay({ refNo }: { refNo: string }) {
  return (
    <p className="say-ref">
      Your reference number <b>{refNo}</b>
    </p>
  );
}

/** After a found report, until security has the item. */
export function HandInSteps({ refNo }: { refNo: string }) {
  return (
    <>
      <RefToSay refNo={refNo} />
      <ol className="do-n">
        <li>
          <b>Take the item to security</b>
          <span>
            {SECURITY_OFFICE}. Please go today, so its owner can get it back soon.
          </span>
        </li>
        <li>
          <b>
            Say the number <span className="code">{refNo}</span>
          </b>
          <span>Security finds your report with it, so you do not have to explain it again.</span>
        </li>
        <li>
          <b>Give them the item</b>
          <span>Only then is it shown to others on the website. You get a notice when it goes back to its owner.</span>
        </li>
      </ol>
    </>
  );
}

/** For an item that somebody asked for, or that security set beside a lost report. */
export function GetBackSteps({ refNo, waiting = false }: { refNo: string; waiting?: boolean }) {
  return (
    <ol className="do-n">
      {waiting && (
        <li>
          <b>Security reads what you wrote</b>
          <span>The answer comes here in My reports. You do not have to wait for it: you may also go there now.</span>
        </li>
      )}
      <li>
        <b>Go to security</b>
        <span>
          {SECURITY_OFFICE}.
        </span>
      </li>
      <li>
        <b>Bring your student or staff card</b>
        <span>
          Say the number <strong className="code">{refNo}</strong>. An IC or a passport is fine too.
        </span>
      </li>
      <li>
        <b>Answer a few questions about it</b>
        <span>
          Something that only the owner knows, for example a scratch, what is inside, or how to unlock it. Security then
          writes down your name and takes a photo of you with the item, if you agree.
        </span>
      </li>
    </ol>
  );
}
