import assert from "node:assert/strict";
import { test } from "node:test";
import { READY } from "@/components/help-chat/ready";
import { decideTopic, GREETING, THANKS } from "@/lib/ai/help-topic";

const REPORT = "How do I report?";
const GET_BACK = "How do I get my item back?";
const OFFICE = "Where is the security office?";

/** `asked` gets the answer of the ready question `ready`. */
const answers = (asked: string, ready: string) => {
  const answer = READY.find(({ question }) => question === ready)?.answer;
  assert.ok(answer, `no ready question "${ready}"`);
  assert.deepEqual(decideTopic([asked]), { kind: "ready", answer, about: true }, asked);
};
const kind = (...questions: string[]) => decideTopic(questions).kind;

test("each ready question gets its own answer", () => {
  READY.forEach(({ question }) => answers(question, question));
});

test("a ready question in other words, in Malay or in Chinese gets the same answer", () => {
  answers("please, how to report a lost item?", REPORT);
  answers("macam mana nak lapor barang hilang", REPORT);
  answers("怎么报失物品？", REPORT);
  answers("how can I get my stuff back", GET_BACK);
  answers("di mana pejabat keselamatan", OFFICE);
  answers("保安室在哪里", OFFICE);
});

test("a ready question with a typing mistake is still understood", () => {
  answers("how do i repotr", REPORT);
  answers("wher is the securty office", OFFICE);
});

test("a greeting or thanks gets a fixed friendly line", () => {
  assert.deepEqual(decideTopic(["hello"]), { kind: "ready", answer: GREETING, about: false });
  assert.deepEqual(decideTopic(["thank you"]), { kind: "ready", answer: THANKS, about: false });
});

test("a question with more in it than a ready question goes to AI", () => {
  for (const question of ["how do I report a lost wallet that had my IC in it", "where is the library", "UW-2-5 在哪里"]) {
    assert.equal(kind(question), "ask", question);
  }
});

test("another task with no word of the site is refused without AI", () => {
  for (const question of ["write me a poem about the sea", "what is 12 x 4", "translte this sentence", "帮我写一首诗", "who is Elon Musk"]) {
    assert.equal(kind(question), "unrelated", question);
  }
});

test("in doubt the question goes to AI: a word of the site, or a short follow-up to a real answer", () => {
  assert.equal(kind("can I write a poem about my lost wallet"), "ask");
  assert.equal(kind("is this a joke"), "ask");
  assert.equal(kind("where is the library", "and the weather?"), "ask");
  assert.equal(kind("hello", "what is the weather"), "unrelated");
});
