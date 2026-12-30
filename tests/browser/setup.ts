import { STAND_IN_PORT } from "./settings";
import { startStandIn } from "./stand-in";

export default async function setup() {
  const standIn = await startStandIn(STAND_IN_PORT);
  return async () => {
    await standIn.close();
    if (standIn.unknown.size > 0)
      throw new Error(
        `The site asked for something that the stand-in does not know:\n${[...standIn.unknown].join("\n")}\nAdd an answer to ANSWERS in tests/browser/stand-in.ts.`,
      );
  };
}
