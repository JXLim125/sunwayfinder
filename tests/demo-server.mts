// `npm run demo` with a small server of its own in place of `next dev`, which refuses a second one in this folder.
// tests/demo-run.test.ts starts it: the two usual ports, and the code that the server ends with, if it has to end.
import { runDemo } from "../demo/launch";

const [publicPort, staffPort, fails] = process.argv.slice(2).map(Number);

const code = (port: number) => `
  const say = (words) => new Promise((done) => process.stdout.write(words, () => setTimeout(done, 50)));
  (async () => {
    if (${Number.isInteger(fails)}) {
      await say("Ready in 1ms\\n");
      process.exit(${fails || 0});
    }
    require("node:http").createServer((_, answer) => answer.end()).listen(${port}, "127.0.0.1", async () => {
      process.stderr.write("stand-in " + process.env.NEXT_PUBLIC_SUPABASE_URL + "\\n");
      await say("Ready");
      await say(" in 1ms\\n");
      await say("Ready in 1ms\\n");
      await say("Ready in 1ms\\n");
    });
  })();
`;

await runDemo({ usual: { publicPort, staffPort }, server: (port) => ["-e", code(port)] });
