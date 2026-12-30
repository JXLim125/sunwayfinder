import { expect, test, type Page } from "@playwright/test";
import { ADMIN, PASSWORD, SECURITY, STUDENT, type Person } from "./made-up";
import { PUBLIC_SITE, STAFF_SITE } from "../../demo/settings";

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const COMPUTER = { viewport: { width: 1280, height: 800 } };

const PAGES = ["To do", "Hand in", "Shelf", "All items", "Lost reports", "History"];

const menu = (page: Page) => page.getByRole("navigation", { name: "Staff menu" });
/** "To do" has its number behind the name. */
const inMenu = (page: Page, name: string) => menu(page).getByRole("link", { name: new RegExp(`^${name}`) });
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const logInTitle = (page: Page) => page.getByRole("heading", { level: 1, name: "Staff log in" });

async function logIn(page: Page, { login_id }: Person) {
  await page.getByLabel("Staff ID").fill(login_id);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
}

async function open(page: Page, name: string) {
  await inMenu(page, name).click();
  await expect(title(page, name)).toBeVisible();
}

async function opensEveryPage(page: Page) {
  await expect(title(page, "To do")).toBeVisible();
  await expect(page.getByText("My name is inside the strap")).toBeVisible();
  await expect(page.getByRole("heading", { name: "New reports" })).toBeVisible();

  await open(page, "Hand in");
  await expect(page.getByRole("heading", { name: "Already reported online?" })).toBeVisible();
  await expect(page.getByText("Grey bag")).toBeVisible();

  await open(page, "Shelf");
  await expect(page.getByRole("link", { name: /^Slot A-01 .*F-9003, Blue umbrella/ })).toBeVisible();
  await expect(page.getByText("Box 1")).toBeVisible();

  await open(page, "Lost reports");
  await page.getByRole("link", { name: "Red mug" }).click();
  await expect(title(page, "Red mug")).toBeVisible();
  await expect(page.getByText("A small chip at the edge")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Which item is it?" })).toBeVisible();

  await open(page, "History");
  const line = page.getByRole("region", { name: "History" }).getByRole("listitem").filter({ hasText: "F-9003" });
  await expect(line.getByText("Received", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(line.getByText("Test Security (SEC999)").filter({ visible: true })).toBeVisible();

  await open(page, "All items");
  await page.getByRole("link", { name: "Blue umbrella" }).click();
  await expect(page).toHaveURL(/\/staff\/items\/[0-9a-f-]+$/);
  await expect(title(page, "Blue umbrella")).toBeVisible();
  await expect(page.getByRole("region", { name: "About this item" })).toContainText("White dots and a wooden handle");
}

test.describe("the staff site", () => {
  test.use({ baseURL: STAFF_SITE, ...COMPUTER });

  test("opens the staff Log in for a visitor, and the public site has no such page", async ({ page }) => {
    await page.goto("/staff/items");
    await expect(page).toHaveURL("/login/staff?next=%2Fstaff%2Fitems");
    await expect(logInTitle(page)).toBeVisible();

    await page.goto(`${PUBLIC_SITE}/staff/items`);
    await expect(title(page, "Page not found")).toBeVisible();
  });

  test("does not let a student in", async ({ page }) => {
    await page.goto("/login/staff");
    await logIn(page, STUDENT);
    await expect(page.getByText("This is the staff login. Students log in on the public site.")).toBeVisible();
    await page.goto("/staff");
    await expect(logInTitle(page)).toBeVisible();
  });

  test("shows security every page but Settings, until the log out", async ({ page }) => {
    await page.goto("/login/staff");
    await logIn(page, SECURITY);
    await expect(page).toHaveURL("/staff");
    await expect(menu(page).getByRole("link")).toHaveText(PAGES.map((name) => new RegExp(`^${name}`)));
    await opensEveryPage(page);

    await page.goto("/staff/settings");
    await expect(title(page, "Page not found")).toBeVisible();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL("/login/staff");
    await expect(logInTitle(page)).toBeVisible();
  });

  test("shows an admin Settings too", async ({ page }) => {
    await page.goto("/login/staff");
    await logIn(page, ADMIN);
    await expect(menu(page).getByRole("link")).toHaveText([...PAGES, "Settings"].map((name) => new RegExp(`^${name}`)));
    await opensEveryPage(page);
    await open(page, "Settings");
    await expect(page.getByRole("heading", { name: "Shelf size" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download all items (CSV)" })).toBeVisible();
  });
});

test.describe("security on a phone", () => {
  test.use({ baseURL: STAFF_SITE, ...PHONE });

  test('has the menu at the bottom, and "More" opens the rest', async ({ page }) => {
    await page.goto("/login/staff");
    await logIn(page, SECURITY);
    await expect(title(page, "To do")).toBeVisible();
    for (const name of PAGES.slice(0, 4)) {
      const box = (await inMenu(page, name).boundingBox())!;
      expect(box.y, name).toBeGreaterThan(PHONE.viewport.height - 100);
    }
    await expect(inMenu(page, "History")).toBeHidden();

    await menu(page).getByRole("button", { name: "More" }).click();
    await expect(inMenu(page, "Lost reports")).toBeVisible();
    await expect(inMenu(page, "Settings")).toBeHidden();
    await open(page, "History");
    await expect(inMenu(page, "Lost reports")).toBeHidden();
  });
});
