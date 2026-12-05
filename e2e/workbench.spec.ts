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

test("descriptor restore keeps spring parameters when state and properties agree", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByTestId("tab-spring").click()

  const dock = page.locator("textarea").first()
  const raw = await dock.inputValue()
  const descriptor = JSON.parse(raw) as {
    properties: Record<string, number | string | boolean>
    state: {
      params: { mass: number; k: number; damping: number }
      x: number
      v: number
      time: number
      running: boolean
      history: Array<{ t: number; x: number }>
    }
  }
  descriptor.state.params.k = 22
  descriptor.state.x = 0.8
  descriptor.state.v = 0
  descriptor.state.time = 1.5
  descriptor.state.history = [{ t: 1.5, x: 0.8 }]
  descriptor.properties.k = 22
  descriptor.properties.x = 0.8
  descriptor.properties.v = 0
  descriptor.properties.time = 1.5
  descriptor.properties.a = Number(((-22 * 0.8) / 1).toFixed(3))
  await dock.fill(JSON.stringify(descriptor, null, 2))
  await page.getByRole("button", { name: "校验并恢复" }).click()
  await expect(page.getByTestId("descriptor-message")).toHaveText("已从描述恢复对象")
  await expect(page.getByText("0.80").first()).toBeVisible()
  await expect(page.locator('input[type="range"]').nth(1)).toHaveValue("22")
})

test("descriptor restore rejects spring authority conflicts", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("tab-spring").click()

  const dock = page.locator("textarea").first()
  const descriptor = JSON.parse(await dock.inputValue()) as {
    properties: { k: number }
    state: { params: { k: number } }
  }
  descriptor.properties.k = 22
  descriptor.state.params.k = 8
  await dock.fill(JSON.stringify(descriptor, null, 2))
  await page.getByRole("button", { name: "校验并恢复" }).click()
  await expect(page.getByTestId("descriptor-message")).toContainText("authority_conflict")
})

test("mock generation: create a spring from text, confirm, and run it", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("open-create").click()
  await expect(page.getByTestId("provider-label")).toContainText("Mock")
  await page.getByRole("button", { name: "弹簧 + 机械能" }).click()
  await page.getByTestId("generate").click()
  await expect(page.getByTestId("preview-name")).toHaveText("弹簧振子")
  await expect(page.getByTestId("generation-result")).toContainText("mechanical-energy")
  await page.getByTestId("confirm-create").click()

  await expect(page.getByTestId("object-library")).toBeVisible()
  await expect(page.getByTestId("object-view")).toBeVisible()
  await expect(page.getByRole("button", { name: "继续" })).toBeVisible()
  await expect(page.locator('input[type="range"]').nth(1)).toHaveValue("15")

  // Persisted: survives reload and comes back paused.
  await page.reload()
  await page.getByTestId("library-item").first().click()
  await expect(page.getByTestId("object-view")).toBeVisible()
  await expect(page.locator('input[type="range"]').nth(1)).toHaveValue("15")
})

test("mock generation reports unsupported requests without creating objects", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("open-create").click()
  await page.getByRole("button", { name: "不支持的需求" }).click()
  await page.getByTestId("generate").click()
  await expect(page.getByTestId("unsupported-reason")).toBeVisible()
  await expect(page.getByTestId("confirm-create")).toHaveCount(0)
  await expect(page.getByTestId("object-library")).toHaveCount(0)
})
