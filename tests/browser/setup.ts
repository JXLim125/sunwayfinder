import { STAND_IN_PORT } from "../../demo/settings";
import { startStandIn } from "../../demo/stand-in";
import { TEST_DATA } from "./made-up";

export default async function setup() {
  const standIn = await startStandIn(STAND_IN_PORT, TEST_DATA);
  return async () => {
    await standIn.close();
    if (standIn.unknown.size > 0)
      throw new Error(
        `The site asked for something that the stand-in does not know:\n${[...standIn.unknown].join("\n")}\nAdd an answer to answersFor in demo/stand-in.ts.`,
      );
  };
}
