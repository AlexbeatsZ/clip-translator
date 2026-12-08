import { expect, test } from "@playwright/test";

async function openPanel(page: import("@playwright/test").Page, scenario = "text") {
  await page.goto(`/?view=result&mock=${scenario}`);
  await expect(page.getByRole("textbox", { name: "原文", exact: true })).toBeVisible();
}

test("close icon and Escape dismiss the panel even when pinned", async ({ page }) => {
  await openPanel(page);
  await page.evaluate(async () => {
    const ipcPath = "/src/lib/ipc.ts";
    const { api } = await import(/* @vite-ignore */ ipcPath);
    let dismissed = 0;
    api.dismissResult = async () => {
      document.documentElement.dataset.dismissed = String(++dismissed);
    };
  });
  const pin = page.getByRole("button", { name: "固定浮窗", exact: true });
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "关闭", exact: true }).locator("svg").click();
  await expect(page.locator("html")).toHaveAttribute("data-dismissed", "1");
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await pin.click();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-dismissed", "2");
  await expect(pin).toHaveAttribute("aria-pressed", "false");
});

test("edited original uses the same type/color as the result and translates the draft", async ({ page }) => {
  await openPanel(page);
  const source = page.getByRole("textbox", { name: "原文", exact: true });
  const styles = await page.evaluate(() => {
    const source = getComputedStyle(document.querySelector(".source-text")!);
    const result = getComputedStyle(document.querySelector(".translated-text")!);
    return ["fontFamily", "fontSize", "fontWeight", "lineHeight", "color"].map((key) => [source[key as keyof CSSStyleDeclaration], result[key as keyof CSSStyleDeclaration]]);
  });
  for (const [sourceStyle, resultStyle] of styles) expect(sourceStyle).toEqual(resultStyle);
  await source.fill("Translate this edited original.");
  await page.getByRole("button", { name: "翻译", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(source).toHaveValue("Translate this edited original.");
  await expect(page.locator(".translated-text")).toContainText("Translate this edited original.");
});

test("clear invalidates an in-flight result, keeps focus, and allows keyboard submission", async ({ page }) => {
  await openPanel(page);
  const source = page.getByRole("textbox", { name: "原文", exact: true });
  await source.fill("Old request should never return");
  await page.getByRole("button", { name: "翻译", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.getByRole("button", { name: "清空原文", exact: true }).click();
  await expect(source).toHaveValue("");
  await expect(source).toBeFocused();
  await page.waitForTimeout(850);
  await expect(page.locator(".translated-text")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "复制译文", exact: true })).toBeDisabled();
  await source.fill("A new manual request");
  await source.press("Control+Enter");
  await expect(page.locator(".translated-text")).toContainText("A new manual request");
});

test("an empty clipboard still opens an editor; changing language translates edited text", async ({ page }) => {
  await openPanel(page, "no-input");
  const source = page.getByRole("textbox", { name: "原文", exact: true });
  await expect(source).toHaveValue("");
  await expect(page.getByRole("button", { name: "翻译", exact: true })).toBeDisabled();
  await source.fill("Manual text without a selection");
  await page.getByRole("combobox", { name: "目标语言" }).selectOption("en");
  await expect(page.locator(".translated-text")).toHaveText("【en】Manual text without a selection…");
});

test("long input stays editable without horizontal overflow and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await openPanel(page, "long");
  const source = page.getByRole("textbox", { name: "原文", exact: true });
  await source.fill("中文与 English 的长段落。".repeat(100));
  const dimensions = await source.evaluate((element) => ({ client: element.clientHeight, scroll: element.scrollHeight }));
  expect(dimensions.client).toBeLessThanOrEqual(240);
  expect(dimensions.scroll).toBeGreaterThan(dimensions.client);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "翻译", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  expect(await page.locator(".md3-circular").evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
});
