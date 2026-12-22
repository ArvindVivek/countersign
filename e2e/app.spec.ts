import { expect, test, type Page } from "@playwright/test";

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems, "errors in the browser console").toEqual([]));

const guide = (page: Page) => page.getByRole("complementary", { name: "Guide" });
async function open(page: Page) {
  await page.goto("/start");
  await page.getByRole("button", { name: "Open the practice company" }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 40_000 });
  await expect(guide(page).getByText("Step 1 of 14")).toBeVisible();
}
/** Presses the guide's main button and waits until it has moved on to the stop with this title. */
async function step(page: Page, cta: string, title: string) {
  await guide(page).getByRole("button", { name: cta, exact: true }).click();
  await expect(guide(page).getByRole("heading", { name: title })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-tour-on]"), `the part "${title}" talks about has a frame`).toHaveCount(1);
}
const toProof = async (page: Page) => {
  await step(page, "Receive the morning mail", "A proven bill only needs your OK");
  await step(page, "Receive a suspicious bill", "Who could have faked this?");
};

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

test("the guide walks through every feature on its real page, from the first mail to a full recovery", async ({ page }) => {
  await open(page);
  const main = page.getByRole("main");
  await step(page, "Receive the morning mail", "A proven bill only needs your OK");
  await expect(main.getByText("Pioneer Crane").first()).toBeVisible();
  await step(page, "Receive a suspicious bill", "Who could have faked this?");
  await expect(main.getByRole("heading", { name: "Harbor Paving wants a new bank account" })).toBeVisible();
  await step(page, "Call the number in the email", "Calling the sender proves nothing");
  await main.getByRole("tab", { name: "Proof" }).click();
  await main.getByRole("tabpanel", { name: "Proof" }).getByText("Every item in full").click();
  await expect(main.getByText("Does not count. Came through a contact we never confirmed").first()).toBeVisible();
  await step(page, "Call the number in the contract", "A number we already trusted settles it");
  await expect(main.getByText("Contradicted").filter({ visible: true }).first()).toBeVisible();
  await step(page, "Next", "Follow the money");
  await step(page, "Next", "What we know about each vendor");
  await step(page, "Next", "Four agents do the checking");
  await step(page, "Next", "One rule decides, and it isn’t AI");
  await step(page, "Next", "Attack it yourself");
  await step(page, "Run three attacks", "Every refused call is listed");
  await expect(page.getByRole("link", { name: /Blocked calls/ })).toContainText("3");
  await step(page, "Pay one bill without the rule", "Without the rule, the money is gone");
  await expect(page.getByText("Two-party rule is off"), "the rule is never left off").toHaveCount(0);
  await step(page, "Report the money missing", "Get it back");
  await expect(main.getByText("$61,900.00").first()).toBeVisible();
  await step(page, "Next", "Every step is on record");
  await guide(page).getByRole("button", { name: "Finish" }).click();
  await expect(guide(page)).toBeHidden();
});

test("the guide can be left, reopened and stepped back at any point", async ({ page }) => {
  await open(page);
  await toProof(page);
  await guide(page).getByRole("button", { name: "Back" }).click();
  await expect(guide(page).getByText("Step 2 of 14")).toBeVisible();
  await page.getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL(/payments$/);
  await guide(page).getByRole("button", { name: "Show me" }).click();
  await expect(page).toHaveURL(/requests/);
  await guide(page).getByRole("button", { name: "Close the guide" }).click();
  await expect(guide(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(guide(page), "it stays closed").toBeHidden();
  await page.getByRole("button", { name: "Guide", exact: true }).click();
  await expect(guide(page).getByText("Step 2 of 14")).toBeVisible();
});

test("staff find a number for a new vendor, and someone else calls it", async ({ page }) => {
  await open(page);
  await page.goto("/app/lab");
  await page.getByLabel("From", { exact: true }).fill("Alma Reyes");
  await page.getByLabel("Email address").fill("office@bluestonemasonry.com");
  await page.getByLabel("Subject").fill("New vendor setup");
  await page.getByLabel("Message").fill("We would like to be set up as a vendor. Bluestone Masonry banks at Union Harbor Credit Union, account ending 2946.\n\nCall me at (555) 555-0171\nAlma");
  await page.getByRole("button", { name: "Send the email" }).click();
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
  await expect(page.getByRole("main").getByText("Proven").filter({ visible: true }).first()).toBeVisible();
});

test("a call plays with its words, and the request keeps the transcript", async ({ page }) => {
  await open(page);
  await toProof(page);
  await step(page, "Call the number in the email", "Calling the sender proves nothing");
  const main = page.getByRole("main");
  await expect(main.getByText("Did you ask us to pay you at a new bank?")).toBeVisible();
  await expect(main.getByText("Yes, that is our new account.")).toBeVisible({ timeout: 20_000 });
  await expect(main.getByText("They said yes, but it doesn’t count")).toBeVisible({ timeout: 20_000 });
});

test("opening the demo again starts it over, and the old one can still be continued", async ({ page }) => {
  await open(page);
  await step(page, "Receive the morning mail", "A proven bill only needs your OK");
  await guide(page).getByRole("button", { name: "Close the guide" }).click();
  await page.goto("/start");
  await page.getByRole("link", { name: "Continue where you left off" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("main").getByText("Pioneer Crane bill PC-1142").first()).toBeVisible();
  await open(page);
  await expect(guide(page).getByRole("button", { name: "Receive the morning mail" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Pioneer Crane bill PC-1142")).toHaveCount(0);
});

test("the demo can be started over", async ({ page }) => {
  await open(page);
  await step(page, "Receive the morning mail", "A proven bill only needs your OK");
  await guide(page).getByRole("button", { name: "All steps" }).click();
  await page.getByRole("menuitem", { name: "Restart the demo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start over" }).click();
  await expect(guide(page).getByRole("button", { name: "Receive the morning mail" })).toBeVisible({ timeout: 40_000 });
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
