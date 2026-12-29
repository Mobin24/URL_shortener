import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

test("sign up, create a link, follow it, see the click", async ({
  page,
  context,
}) => {
  // The content security policy reports what it blocks as console errors.
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // A signed-out visitor's first request is answered with 401.
    if (message.type() === "error" && !message.text().includes("401")) {
      problems.push(message.text());
    }
  });

  const site = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end("<title>The long page</title>");
  });
  site.listen(0, "127.0.0.1");
  await once(site, "listening");
  const target = `http://127.0.0.1:${(site.address() as AddressInfo).port}/a/long/page`;

  try {
    await page.goto("/");
    await page.getByRole("link", { name: "Create account" }).click();
    await page.getByLabel("Email").fill("visitor@example.com");
    await page.getByLabel("Password").fill("a long enough password");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("No links yet.")).toBeVisible();

    await page.getByLabel("Paste a long address").fill(target);
    await page.getByRole("button", { name: "Choose the name" }).click();
    await page.getByLabel("Name").fill("my-page");
    await page.getByRole("button", { name: "Shorten" }).click();

    const row = page.getByRole("listitem").filter({ hasText: "my-page" });
    await expect(row).toContainText(target);

    const opened = context.waitForEvent("page");
    await row.getByRole("link", { name: "my-page" }).click();
    await expect(await opened).toHaveTitle("The long page");
    await expect(await opened).toHaveURL(target);

    await page.reload();
    await row.getByRole("link", { name: "1 click" }).click();
    await expect(
      page.getByRole("heading", { name: "1 click in the last 30 days" }),
    ).toBeVisible();
    await expect(page.getByText("Chrome")).toBeVisible();

    await page.getByRole("link", { name: "Back to your links" }).click();
    await row.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete link" }).click();
    // The button that had the focus is gone.
    await expect(
      page.getByRole("heading", { name: "Your links" }),
    ).toBeFocused();
    await page.reload();
    await expect(page.getByText("No links yet.")).toBeVisible();

    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(problems).toEqual([]);
  } finally {
    site.close();
  }
});
