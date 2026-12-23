import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawDir = path.join(root, "docs", "raw");
fs.mkdirSync(rawDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  locale: "he-IL",
  recordVideo: { dir: rawDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();

async function pause(ms = 1200) {
  await page.waitForTimeout(ms);
}

async function finish() {
  const video = page.video();
  await context.close();
  await browser.close();
  return video ? video.path() : null;
}

try {
await page.goto("http://localhost:5173", { waitUntil: "networkidle" });
await pause(800);
await page.getByPlaceholder("050-0000000").fill("050-0000001");
await page.getByRole("button", { name: "קבלת קוד" }).click();
await page.locator('input[type="password"]').fill("123456");
await page.getByRole("button", { name: "התחברות" }).click();
await page.getByRole("button", { name: "מפה ורשימה" }).waitFor();
await pause(1500);

await page.locator("label", { hasText: "עיר" }).locator("select").selectOption("נתניה");
await page.getByPlaceholder("שם, עיר או תוכנית").fill("ויצמן");
await pause(1500);
await page.getByRole("button", { name: "פרטים ועדכון" }).first().click();
await page.getByText("נתניה ·").waitFor();
await pause(2000);

await page.goto("http://localhost:5174", { waitUntil: "networkidle" });
await pause(1000);
await page.getByPlaceholder("אפשר גם לכתוב את השאלה").fill("אילו פרויקטים יש בירושלים?");
await page.getByRole("button", { name: "שלח" }).click();
await page.getByText("18 בסך הכול, חמישה מפורטים").waitFor({ timeout: 20000 });
await page.getByRole("button", { name: "שלח" }).waitFor({ state: "visible" });
await page.waitForFunction(() => !document.querySelector("button[type='submit']")?.disabled, null, { timeout: 30000 });
await pause(1500);

await page.getByPlaceholder("אפשר גם לכתוב את השאלה").fill("עדכן את ויצמן לשלב ביצוע");
await page.getByRole("button", { name: "שלח" }).click();
await page.getByPlaceholder("קוד בן 6 ספרות").waitFor({ timeout: 15000 });
await pause(800);
await page.getByPlaceholder("קוד בן 6 ספרות").fill("123456");
await page.getByRole("button", { name: "זהה מנהל" }).click();
await page.getByText("באיזו עיר?").waitFor({ timeout: 20000 });
await page.waitForFunction(() => !document.querySelector("button[type='submit']")?.disabled, null, { timeout: 30000 });
await pause(800);

await page.getByPlaceholder("אפשר גם לכתוב את השאלה").fill("נתניה");
await page.getByRole("button", { name: "שלח" }).click();
await page.getByText("לאשר?").waitFor({ timeout: 20000 });
await page.waitForFunction(() => !document.querySelector("button[type='submit']")?.disabled, null, { timeout: 30000 });
await pause(800);

await page.getByPlaceholder("אפשר גם לכתוב את השאלה").fill("כן");
await page.getByRole("button", { name: "שלח" }).click();
await page.getByText("עבר לשלב ביצוע").waitFor({ timeout: 20000 });
await page.waitForFunction(() => !document.querySelector("button[type='submit']")?.disabled, null, { timeout: 30000 });
await pause(1500);

await page.goto("http://localhost:5173", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "מפה ורשימה" }).waitFor();
await page.locator("label", { hasText: "עיר" }).locator("select").selectOption("נתניה");
await page.getByPlaceholder("שם, עיר או תוכנית").fill("ויצמן");
await pause(1500);
await page.getByRole("button", { name: "פרטים ועדכון" }).first().click();
await page.locator(".history p").filter({ hasText: "נתניה" }).filter({ hasText: "ביצוע" }).waitFor({ timeout: 15000 });
await pause(3500);

} finally {
  const recorded = await finish();
  console.log(recorded);
}
