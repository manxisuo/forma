import { expect, test } from "@playwright/test"

test("workbench loads and switches experiments", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Forma" })).toBeVisible()
  await expect(page.getByText("交互式三角形")).toBeVisible()

  await page.getByTestId("tab-spring").click()
  await expect(page.getByText("弹簧振子")).toBeVisible()
  await expect(page.getByRole("button", { name: "继续" })).toBeVisible()

  await page.getByTestId("tab-tcp").click()
  await expect(page.getByText("TCP 状态机")).toBeVisible()
  await expect(page.getByRole("button", { name: "主动打开" })).toBeVisible()
})

test("tcp handshake reaches ESTABLISHED", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("tab-tcp").click()
  await page.getByRole("button", { name: "主动打开" }).click()
  await page.getByRole("button", { name: "收到 SYN+ACK" }).click()
  await expect(page.getByText("ESTABLISHED").first()).toBeVisible()
})
