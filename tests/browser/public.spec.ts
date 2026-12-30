import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, STUDENT } from "./made-up";

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const COMPUTER = { viewport: { width: 1280, height: 800 } };

const menu = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });
const logInLink = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Log in" });

async function logIn(page: Page, password = PASSWORD) {
  await page.getByLabel("Student, lecturer or staff ID").fill(STUDENT.login_id);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test.describe("a visitor on a phone", () => {
  test.use(PHONE);

  test("has no bar at the bottom and no empty gap, and the logo opens Home", async ({ page }) => {
    await page.goto("/privacy");
    await expect(logInLink(page)).toBeVisible();
    await expect(menu(page)).toBeHidden();
    const link = page.getByRole("contentinfo").getByRole("link", { name: "Privacy" });
    const gap = await link.evaluate((last) => document.documentElement.scrollHeight - scrollY - last.getBoundingClientRect().bottom);
    expect(gap, "free space under the last link").toBeLessThan(40);

    await page.getByRole("link", { name: "SunwayFinder" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Lost something? Check the cabinet." })).toBeVisible();
    await expect(menu(page)).toBeHidden();
  });
});

test.describe("a visitor on a computer", () => {
  test.use(COMPUTER);

  test("has Home and Log in at the top", async ({ page }) => {
    await page.goto("/privacy");
    await expect(menu(page).getByRole("link")).toHaveText(["Home"]);
    await logInLink(page).click();
    await expect(page).toHaveURL("/login");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await menu(page).getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL("/");
  });

  for (const [name, next, reason] of [
    ["Report a lost item", "/report?kind=lost", "Log in to report an item."],
    ["Search by photo", "/find", "Log in to find your item by photo."],
  ])
    test(`goes straight to Log in with "${name}"`, async ({ page }) => {
      await page.goto("/");
      const opened: string[] = [];
      page.on("framenavigated", (frame) => opened.push(new URL(frame.url()).pathname));
      await page.getByRole("link", { name }).click();
      await expect(page.getByText(reason)).toBeVisible();
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(next)}`);
      expect(opened, "the pages on the way").not.toContain(next.split("?")[0]);
    });

  test("searches the list and opens an item", async ({ page }) => {
    await page.goto("/");
    const items = page.getByRole("region", { name: /on this page/ }).getByRole("heading", { level: 3 });
    await expect(items).toHaveCount(3);
    await page.getByRole("searchbox", { name: "Search" }).fill("umbrella");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(items).toHaveText(["Blue umbrella"]);
    await page.getByRole("link", { name: "Blue umbrella" }).click();
    await expect(page).toHaveURL("/items/F-9003");
    await expect(page.getByRole("heading", { level: 1, name: "Blue umbrella" })).toBeVisible();
    await expect(page.getByText("White dots and a wooden handle")).toBeVisible();
    await expect(page.getByRole("link", { name: "This is mine" })).toBeVisible();
  });

  test("keeps what was typed before the page was ready", async ({ page }) => {
    let start = () => {};
    const typed = new Promise<void>((done) => (start = done));
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await typed;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByRole("searchbox", { name: "Search" });
    await field.fill("umbrella");
    start();
    // React marks an element when it takes it over. No person sees this moment.
    await expect.poll(() => field.evaluate((input) => Object.keys(input).some((key) => key.startsWith("__react")))).toBe(true);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(field).toHaveValue("umbrella");
    await expect(page.getByRole("region", { name: /on this page/ }).getByRole("heading", { level: 3 })).toHaveText(["Blue umbrella"]);
  });

  test("gets Log in for the address of a member page", async ({ page }) => {
    await page.goto("/my-reports");
    await expect(page).toHaveURL("/login?next=%2Fmy-reports");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByText("Log in to see your reports.")).toBeVisible();
  });
});

test.describe("a student on a phone", () => {
  test.use(PHONE);

  test("has the bar from the log in to the log out", async ({ page }) => {
    await page.goto("/login");
    await logIn(page, "a-wrong-password");
    await expect(page.getByText("Wrong ID or password.")).toBeVisible();
    await expect(menu(page)).toBeHidden();

    const hasBar = async () => {
      await expect(menu(page).getByRole("link")).toHaveText(["Home", "Report", "Find my item", "My reports"]);
      const bar = (await menu(page).boundingBox())!;
      expect(bar.y + bar.height, "the end of the bar").toBeCloseTo(PHONE.viewport.height, 0);
    };
    await logIn(page);
    await expect(page).toHaveURL("/my-reports");
    await hasBar();
    await page.reload();
    await hasBar();

    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByText("You are logged out.")).toBeVisible();
    await expect(logInLink(page)).toBeVisible();
    await expect(menu(page)).toBeHidden();
  });
});

test.describe("a student on a computer", () => {
  test.use(COMPUTER);

  test("opens Report, Find my item and My reports", async ({ page }) => {
    await page.goto("/login");
    await logIn(page);
    await expect(page).toHaveURL("/my-reports");

    await menu(page).getByRole("link", { name: "Report", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Report a lost or found item" })).toBeVisible();
    await menu(page).getByRole("link", { name: "Find my item" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Find my item by photo" })).toBeVisible();
    await expect(page.getByText("Photo of your lost item")).toBeVisible();
    await menu(page).getByRole("link", { name: "My reports" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My reports" })).toBeVisible();
    await expect(page.getByRole("link", { name: /L-9001/ })).toContainText("Red mug");
  });
});
