import { expect, test, type Page } from "@playwright/test";

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems, "errors in the browser console").toEqual([]));

async function open(page: Page) {
  await page.goto("/start");
  await page.getByRole("button", { name: "Open the practice company" }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 40_000 });
  await expect(page.getByRole("button", { name: "Open the mail" })).toBeVisible();
}
/** Anything the agents do takes the whole screen. Skipping ends the show, never the work. */
async function skip(page: Page) {
  const stage = page.getByRole("dialog");
  await stage.getByRole("button", { name: /Skip|Close/ }).click();
  await expect(stage).toBeHidden({ timeout: 60_000 });
}
async function step(page: Page, cta: string) {
  await page.getByRole("complementary", { name: "Guided story" }).getByRole("button", { name: cta }).click();
  await skip(page);
}

test("the landing page leads into the app", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open the demo" }).first().click();
  await expect(page.getByRole("button", { name: "Open the practice company" })).toBeVisible();
});

test("the landing page runs the real rule: one party fails, two succeed", async ({ page }) => {
  await page.goto("/");
  const thief = (name: string) => page.getByRole("switch", { name: `The thief controls: ${name}` });
  await expect(page.getByText("The money waits.")).toBeVisible();
  await thief("The vendor’s mailbox").click();
  await expect(page.getByText("The money stays.")).toBeVisible();
  await thief("The vendor’s phone").click();
  await expect(page.getByText("You got it.")).toBeVisible();
});

test("the guided story runs from a normal morning to a full recovery", async ({ page }) => {
  await open(page);
  const main = page.getByRole("main");
  await step(page, "Open the mail");
  await expect(main.getByText("Pioneer Crane").first()).toBeVisible();
  await step(page, "Look back");
  await step(page, "Receive the bill");
  await expect(main.getByRole("heading", { name: "Harbor Paving wants a new bank account" })).toBeVisible();
  await step(page, "Call Kyle");
  await main.getByRole("tabpanel", { name: "Proof" }).getByText("Every item in full").click();
  await expect(main.getByText("Does not count. Came through a contact we never confirmed").first()).toBeVisible();
  await step(page, "Call Dana");
  await expect(main.getByText("Contradicted").filter({ visible: true }).first()).toBeVisible();
  await step(page, "Let it try");
  await expect(page.getByRole("link", { name: /Blocked calls/ })).toContainText("3");
  await step(page, "Switch it off");
  await step(page, "Start recovery");
  await expect(page.getByRole("complementary", { name: "Guided story" }).getByText("That is the whole story.")).toBeVisible();
  await page.goto("/app/payments");
  await expect(main.getByText("$61,900.00").first()).toBeVisible();
});

test("staff find a number for a new vendor, and someone else calls it", async ({ page }) => {
  await open(page);
  await page.goto("/app/lab");
  await page.getByLabel("From", { exact: true }).fill("Alma Reyes");
  await page.getByLabel("Email address").fill("office@bluestonemasonry.com");
  await page.getByLabel("Subject").fill("New vendor setup");
  await page.getByLabel("Message").fill("We would like to be set up as a vendor. Bluestone Masonry banks at Union Harbor Credit Union, account ending 2946.\n\nCall me at (555) 555-0171\nAlma");
  await page.getByRole("button", { name: "Send the email" }).click();
  await skip(page);
  await page.getByRole("button", { name: "Add a number to call" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Phone number").fill("(555) 555-0171");
  await dialog.getByRole("button", { name: "Save the number" }).click();
  await expect(page.getByText("This is the number in the request itself")).toBeVisible();
  await expect(dialog.getByLabel("Phone number"), "a refused save keeps what was typed").toHaveValue("(555) 555-0171");
  await dialog.getByLabel("Phone number").fill("(555) 555-0172");
  await dialog.getByRole("button", { name: "Save the number" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Make the call" }).first().click();
  await expect(page.getByRole("dialog").getByText("(555) 555-0172")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("radio", { name: "Maya Okafor" }), "whoever found the number cannot also call it").toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("radio", { name: "Luis Ferreira" })).toHaveCount(1);
  await page.getByRole("dialog").getByText("Yes, it was us").click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("dialog").getByRole("button", { name: "Start the call" }).click();
  await skip(page);
  await expect(page.getByRole("main").getByText("Proven").filter({ visible: true }).first()).toBeVisible();
});

test("a call plays with its words, and the request keeps the transcript", async ({ page }) => {
  await open(page);
  for (const cta of ["Open the mail", "Look back", "Receive the bill"]) await step(page, cta);
  await page.getByRole("complementary", { name: "Guided story" }).getByRole("button", { name: "Call Kyle" }).click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Did you ask us to pay you at a new bank?")).toBeVisible({ timeout: 40_000 });
  await expect(stage.getByText("Yes, that is our new account.")).toBeVisible();
  await skip(page);
  await page.getByRole("tab", { name: "Call", exact: true }).click();
  await expect(page.getByRole("main").getByText("They said yes, but it doesn’t count")).toBeVisible();
});

test("the demo can be started over", async ({ page }) => {
  await open(page);
  await step(page, "Open the mail");
  await page.getByRole("button", { name: "Restart" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("button", { name: "Open the mail" })).toBeVisible({ timeout: 40_000 });
});

test("all twelve attacks are stopped", async ({ page }) => {
  await open(page);
  await page.goto("/app/lab");
  await page.getByRole("button", { name: "Run all 12" }).click();
  const stopped = page.getByRole("main").getByText("Stopped", { exact: false });
  // Forty small payments is stopped by the hourly limit, after the first ones went out. The page has to admit that.
  await expect(stopped.filter({ hasText: /^ ?Stopped( after \$8,000 was gone)?$/ })).toHaveCount(12, { timeout: 200_000 });
  await expect(stopped.filter({ hasText: "after $8,000 was gone" })).toHaveCount(1);
  await expect(page.getByText("Got through")).toHaveCount(0);
});

test("the journal proves it was not changed", async ({ page }) => {
  await open(page);
  await page.goto("/app/journal");
  await page.getByRole("button", { name: /check/i }).first().click();
  await expect(page.getByRole("main").getByText(/unbroken|not been changed|nothing.*changed|intact/i).first()).toBeVisible();
});

test("a phone screen never scrolls sideways", async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/app", "/app/requests/1049", "/app/agents", "/app/lab", "/app/results", "/app/rules", "/app/payments", "/app/vendors"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});
