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

test("declarative traffic light runs from the fixture without an LLM", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("load-traffic-light").click()
  await expect(page.getByTestId("declarative-view")).toBeVisible()
  const scene = page.getByTestId("declarative-scene")
  await expect(scene.locator("circle")).toHaveCount(3)
  await expect(scene.getByText("红灯")).toBeVisible()

  await page.getByRole("button", { name: "下一阶段" }).click()
  await expect(scene.getByText("绿灯")).toBeVisible()

  await page.getByRole("button", { name: "暂停" }).click()
  await expect(page.getByRole("button", { name: "继续" })).toBeEnabled()
})

test("mock generation: create a traffic light via the create panel and run it", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByTestId("open-create").click()
  await page.getByTestId("create-panel").getByRole("button", { name: "交通信号灯" }).click()
  await page.getByTestId("generate").click()

  await expect(page.getByTestId("preview-name")).toHaveText("交通信号灯")
  await expect(page.getByTestId("declarative-preview")).toBeVisible()
  await expect(page.getByTestId("preview-states")).toContainText("红灯")
  await expect(page.getByTestId("preview-parameters")).toContainText("redDuration")
  await expect(page.getByTestId("preview-counts")).toContainText("3 条转移")
  await page.getByText("原始定义 JSON").click()
  await expect(page.getByTestId("preview-definition-json")).toContainText("traffic-light")
  await page.getByTestId("confirm-create").click()

  await expect(page.getByTestId("object-library")).toBeVisible()
  await expect(page.getByTestId("declarative-view")).toBeVisible()
  const scene = page.getByTestId("declarative-scene")
  await expect(scene.locator("circle")).toHaveCount(3)
  await expect(scene.getByText("红灯")).toBeVisible()
  await page.getByRole("button", { name: "下一阶段" }).click()
  await expect(scene.getByText("绿灯")).toBeVisible()

  // Persisted with its definition: survives reload.
  await page.reload()
  await page.getByTestId("library-item").first().click()
  await expect(page.getByTestId("declarative-view")).toBeVisible()
  await expect(page.getByTestId("declarative-scene").locator("circle")).toHaveCount(3)
})

test("mock generation: pedestrian light reuses the same declarative runtime", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("open-create").click()
  await page.getByTestId("request-input").fill("创建一个行人信号灯")
  await page.getByTestId("generate").click()
  await expect(page.getByTestId("preview-name")).toHaveText("行人信号灯")
  await page.getByTestId("confirm-create").click()
  const scene = page.getByTestId("declarative-scene")
  await expect(scene.getByText("停止").first()).toBeVisible()
  await page.getByRole("button", { name: "下一阶段" }).click()
  await expect(scene.getByText("通行").first()).toBeVisible()
})

test.describe("object evolution", () => {
  async function loadTrafficLight(page: import("@playwright/test").Page) {
    await page.goto("/")
    await page.getByTestId("load-traffic-light").click()
    await expect(page.getByTestId("declarative-view")).toBeVisible()
    await expect(page.getByTestId("revision-badge")).toHaveText("r1")
  }

  const greenSlider = (page: import("@playwright/test").Page) =>
    page.locator('input[type="range"]').nth(1)

  test("evolve green duration to 30 via mock, confirm, undo and redo", async ({ page }) => {
    await loadTrafficLight(page)
    await expect(greenSlider(page)).toHaveValue("20")

    await page.getByTestId("open-evolve").click()
    await expect(page.getByTestId("evolve-base-revision")).toContainText("revision 1")
    await page.getByTestId("evolve-panel").getByRole("button", { name: "绿灯改成 30 秒" }).click()
    await page.getByTestId("evolve-generate").click()

    await expect(page.getByTestId("evolve-summary")).toContainText("30")
    const parameters = page.getByTestId("diff-section-parameters")
    await expect(parameters).toContainText("greenDuration")
    await expect(parameters).toContainText("20 s")
    await expect(parameters).toContainText("30 s")
    await expect(page.getByTestId("diff-section-states")).toContainText("无变化")
    await expect(page.getByTestId("diff-section-presentation")).toContainText("无变化")

    // isolated before / after preview; the live object has not changed yet
    await page.getByTestId("evolve-view-before").click()
    await expect(page.getByTestId("preview-stage")).toContainText("修改前")
    await page.getByTestId("evolve-view-after").click()
    await expect(page.getByTestId("preview-stage")).toContainText("修改后")
    await expect(page.getByTestId("revision-badge")).toHaveText("r1")

    await page.getByTestId("evolve-confirm").click()
    await expect(page.getByTestId("evolve-panel")).toHaveCount(0)
    await expect(page.getByTestId("revision-badge")).toHaveText("r2")
    await expect(page.getByTestId("declarative-view")).toBeVisible()
    await expect(greenSlider(page)).toHaveValue("30")
    await expect(page.getByTestId("undo-object")).toBeEnabled()
    await expect(page.getByTestId("redo-object")).toBeDisabled()

    await page.getByTestId("toggle-history").click()
    await expect(page.getByTestId("history-item")).toHaveCount(2)

    await page.getByTestId("undo-object").click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r3")
    await expect(greenSlider(page)).toHaveValue("20")
    await expect(page.getByTestId("redo-object")).toBeEnabled()

    await page.getByTestId("redo-object").click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r4")
    await expect(greenSlider(page)).toHaveValue("30")

    // revision and definition-level state survive a reload
    await page.reload()
    await page.getByTestId("library-item").first().click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r4")
    await expect(greenSlider(page)).toHaveValue("30")
    await page.getByTestId("undo-object").click()
    await expect(greenSlider(page)).toHaveValue("20")
  })

  test("rejecting a preview leaves the object untouched", async ({ page }) => {
    await loadTrafficLight(page)
    await page.getByTestId("open-evolve").click()
    await page.getByTestId("evolve-request-input").fill("把绿灯时长改成 30 秒")
    await page.getByTestId("evolve-generate").click()
    await expect(page.getByTestId("evolve-summary")).toBeVisible()
    await page.getByTestId("evolve-reject").click()
    await expect(page.getByTestId("evolve-panel")).toHaveCount(0)
    await expect(page.getByTestId("revision-badge")).toHaveText("r1")
    await expect(greenSlider(page)).toHaveValue("20")
    await expect(page.getByTestId("undo-object")).toBeDisabled()
  })

  test("an out-of-range evolution is rejected by validation and never applied", async ({
    page,
  }) => {
    await loadTrafficLight(page)
    await page.getByTestId("open-evolve").click()
    await page.getByTestId("evolve-request-input").fill("把绿灯时长改成 90 秒")
    await page.getByTestId("evolve-generate").click()
    await expect(page.getByTestId("evolve-failed")).toContainText("max 60")
    await expect(page.getByTestId("evolve-confirm")).toHaveCount(0)
    await page.keyboard.press("Escape")
    await expect(page.getByTestId("evolve-panel")).toHaveCount(0)
    await expect(page.getByTestId("revision-badge")).toHaveText("r1")
  })

  test("blink evolution changes computed values and the scene binding", async ({ page }) => {
    await loadTrafficLight(page)
    await page.getByTestId("open-evolve").click()
    await page.getByTestId("evolve-panel").getByRole("button", { name: "绿灯闪烁" }).click()
    await page.getByTestId("evolve-generate").click()
    await expect(page.getByTestId("diff-section-computed")).toContainText("blinkOn")
    await expect(page.getByTestId("diff-section-presentation")).toContainText("绑定 fill 改变")
    await expect(page.getByTestId("diff-section-parameters")).toContainText("无变化")
    await page.getByTestId("evolve-confirm").click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r2")
    await expect(page.getByTestId("declarative-scene").locator("circle")).toHaveCount(3)
  })

  test("a built-in spring evolves its mass through the adapter", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("open-create").click()
    await page.getByRole("button", { name: "弹簧 + 机械能" }).click()
    await page.getByTestId("generate").click()
    await page.getByTestId("confirm-create").click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r1")
    await expect(page.locator('input[type="range"]').nth(0)).toHaveValue("2")

    await page.getByTestId("open-evolve").click()
    await page.getByTestId("evolve-request-input").fill("把质量改成 3kg")
    await page.getByTestId("evolve-generate").click()
    await expect(page.getByTestId("diff-section-properties")).toContainText("2 kg")
    await expect(page.getByTestId("diff-section-properties")).toContainText("3 kg")
    await page.getByTestId("evolve-confirm").click()
    await expect(page.getByTestId("revision-badge")).toHaveText("r2")
    await expect(page.locator('input[type="range"]').nth(0)).toHaveValue("3")

    await page.getByTestId("undo-object").click()
    await expect(page.locator('input[type="range"]').nth(0)).toHaveValue("2")
  })

  test("tcp evolution is reported as unsupported", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("open-create").click()
    await page.getByRole("button", { name: "TCP 客户端握手" }).click()
    await page.getByTestId("generate").click()
    await page.getByTestId("confirm-create").click()
    await page.getByTestId("open-evolve").click()
    await page.getByTestId("evolve-request-input").fill("增加一个新状态")
    await page.getByTestId("evolve-generate").click()
    await expect(page.getByTestId("evolve-unsupported")).toBeVisible()
    await expect(page.getByTestId("evolve-confirm")).toHaveCount(0)
  })
})

test.describe("composition", () => {
  test("vehicle-pedestrian sample runs with control binding", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("load-vehicle-pedestrian").click()
    await expect(page.getByTestId("composition-view")).toBeVisible()
    await expect(page.getByTestId("composition-child-vehicle")).toBeVisible()
    await expect(page.getByTestId("composition-child-pedestrian")).toBeVisible()
    await expect(page.getByTestId("composition-connections")).toContainText("Control")

    await page.getByTestId("composition-toggle").click()
    await expect(page.getByTestId("composition-toggle")).toHaveText("暂停系统")

    // Advance the vehicle into green via inspector "下一阶段" / advance while on red.
    // Select vehicle panel and invoke next until green, or click the scene.
    await page.getByTestId("composition-child-vehicle").click()
    const next = page.getByRole("button", { name: "下一阶段" })
    await next.click() // red → green
    await expect(page.getByTestId("composition-child-pedestrian")).toContainText("stop")
    await expect(page.getByTestId("composition-child-pedestrian")).toContainText("暂停")
  })

  test("spring-display pause stops version growth and persists", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("load-spring-display").click()
    await expect(page.getByTestId("composition-view")).toBeVisible()
    await expect(page.getByTestId("composition-connections")).toContainText("Data")

    await page.getByTestId("composition-toggle").click()
    await page.waitForTimeout(300)
    await page.getByTestId("composition-toggle").click()
    await expect(page.getByTestId("composition-toggle")).toHaveText("运行系统")

    const pausedVersion = Number(await page.getByTestId("composition-version").innerText())
    await page.waitForTimeout(1200)
    const laterVersion = Number(await page.getByTestId("composition-version").innerText())
    expect(laterVersion).toBe(pausedVersion)

    await page.waitForTimeout(2100)
    await page.reload()
    await expect(page.getByTestId("composition-view")).toBeVisible()
    await expect(page.getByTestId("composition-child-oscillator")).toBeVisible()
  })

  test("traffic-vehicle event binding drives the vehicle", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("load-traffic-vehicle").click()
    await expect(page.getByTestId("composition-connections")).toContainText("Event")
    await page.getByTestId("composition-toggle").click()
    await page.getByTestId("composition-child-traffic").click()
    await page.getByRole("button", { name: "下一阶段" }).click()
    await expect(page.getByTestId("composition-child-vehicle")).toContainText("moving")
  })

  test("temperature-control sample loads data+control bindings", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("load-temperature-control").click()
    await expect(page.getByTestId("composition-view")).toBeVisible()
    await expect(page.getByTestId("composition-child-sensor")).toBeVisible()
    await expect(page.getByTestId("composition-child-thermostat")).toBeVisible()
    await expect(page.getByTestId("composition-child-fan")).toBeVisible()
    await expect(page.getByTestId("composition-connections")).toContainText("Data")
    await expect(page.getByTestId("composition-connections")).toContainText("Control")
  })

  test("AI create composition mock preview and confirm", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("open-create-composition").click()
    await expect(page.getByTestId("create-composition-panel")).toBeVisible()
    await page.getByRole("button", { name: "温度控制" }).click()
    await page.getByTestId("generate-composition").click()
    await expect(page.getByTestId("composition-preview-name")).toContainText("温度控制", {
      timeout: 10_000,
    })
    await expect(page.getByTestId("composition-preview-objects")).toBeVisible()
    await expect(page.getByTestId("candidate-composition-preview")).toBeVisible()
    await expect(page.getByTestId("candidate-child-sensor")).toBeVisible()
    await expect(page.getByTestId("candidate-connections")).toContainText("Data")
    await page.getByTestId("candidate-resume").click()
    await expect(page.getByTestId("candidate-pause")).toBeVisible()
    await page.getByTestId("candidate-pause").click()
    await page.getByTestId("confirm-composition").click()
    await expect(page.getByTestId("composition-view")).toBeVisible()
    await expect(page.getByTestId("composition-child-sensor")).toBeVisible()
    await expect(page.getByTestId("composition-child-fan")).toBeVisible()
  })

  test("AI create composition candidate cancel leaves no formal composition", async ({ page }) => {
    await page.goto("/")
    await page.getByTestId("open-create-composition").click()
    await page.getByRole("button", { name: "温度控制" }).click()
    await page.getByTestId("generate-composition").click()
    await expect(page.getByTestId("candidate-composition-preview")).toBeVisible({
      timeout: 10_000,
    })
    await page.getByTestId("cancel-composition-preview").click()
    await expect(page.getByTestId("create-composition-panel")).toHaveCount(0)
    await expect(page.getByTestId("composition-view")).toHaveCount(0)
  })
})
