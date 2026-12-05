import { expect, test } from "@playwright/test"

test("workbench loads and switches experiments", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Forma" })).toBeVisible()
  await expect(page.getByText("交互式三角形")).toBeVisible()
  await expect(page.getByRole("heading", { name: "对象描述" })).toBeVisible()

  await page.getByTestId("tab-spring").click()
  await expect(page.getByText("弹簧振子")).toBeVisible()
  await expect(page.getByRole("button", { name: "继续" })).toBeVisible()

  await page.getByTestId("tab-tcp").click()
  await expect(page.getByText("TCP 状态机")).toBeVisible()
  await expect(page.getByRole("button", { name: "主动打开" })).toBeVisible()
})

test("tcp handshake reaches ESTABLISHED through object behaviors", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("tab-tcp").click()
  await page.getByRole("button", { name: "主动打开" }).click()
  await page.getByRole("button", { name: "收到 SYN+ACK" }).click()
  await expect(page.getByText("ESTABLISHED").first()).toBeVisible()
})

test("descriptor restore keeps spring parameters", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("tab-spring").click()

  const dock = page.locator("textarea").first()
  const raw = await dock.inputValue()
  const descriptor = JSON.parse(raw) as {
    properties: { k: number }
    state: { params: { k: number }; x: number; v: number; time: number }
  }
  descriptor.properties.k = 22
  descriptor.state.params.k = 22
  descriptor.state.x = 0.8
  descriptor.state.v = 0
  descriptor.state.time = 1.5
  await dock.fill(JSON.stringify(descriptor, null, 2))
  await page.getByRole("button", { name: "校验并恢复" }).click()
  await expect(page.getByTestId("descriptor-message")).toHaveText("已从描述恢复对象")
  await expect(page.getByText("0.80").first()).toBeVisible()
  await expect(page.locator('input[type="range"]').nth(1)).toHaveValue("22")
})
