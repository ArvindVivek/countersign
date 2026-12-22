import { expect, test } from "@playwright/test";
test("live story", async ({ page }) => {
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); });
  await page.goto("/start"); await page.getByRole("button", { name: "Open the practice company" }).click(); await expect(page).toHaveURL(/\/app$/);
  const dock = page.getByRole("complementary", { name: "Guided story" });
  const steps = ["Open the mail", "Look back", "Receive the bill", "Call Kyle", "Call Dana", "Let it try", "Switch it off", "Start recovery"];
  for (const [i, s] of steps.entries()) {
    const t = Date.now(); await dock.getByRole("button", { name: s }).click();
    if (steps[i + 1]) await expect(dock.getByRole("button", { name: steps[i + 1] })).toBeEnabled(); else await expect(page.getByText("That is the whole story.")).toBeVisible();
    await page.waitForTimeout(1500); console.log(i, s, ((Date.now() - t) / 1000).toFixed(1) + "s", (await page.locator("main h1").first().innerText()).slice(0, 80), "|", (await page.locator("[role=status],[data-toast]").allInnerTexts()).join(" / ").slice(0, 200));
    await page.screenshot({ path: `test-results/live/${i}.png` });
  }
  for (const p of ["payments", "blocked", "journal"]) { await page.goto(`/app/${p}`); await page.waitForTimeout(1500); await page.screenshot({ path: `test-results/live/${p}.png` }); console.log(p, (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 900)); }
});
