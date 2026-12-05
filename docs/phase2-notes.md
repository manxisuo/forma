# Phase 2 notes — LLM Object Generation

Status: the generation loop is implemented and tested offline. It has **not** been exercised against a real LLM in this repo (no key available), so real-model generation quality is unmeasured.

## What works

Loop: configure model (or Mock) → natural language → preview → confirm → run object → save/restore.

| Area               | Where                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------- |
| Response contract  | `src/ai/contracts/generation-response.ts` (success / partial / unsupported / clarification) |
| Prompt builder     | `src/ai/prompts/builder.ts` (constraints + registry-generated catalog)                      |
| Providers          | `src/ai/providers/` — `mock.ts`, `openai.ts` (proxy / direct), `types.ts`                   |
| Generation service | `src/ai/generation/service.ts` (stages, abort, ≤1 repair, diagnostics)                      |
| Diagnostics        | `src/ai/generation/diagnostics.ts`, `src/ai/redact.ts`                                      |
| Settings           | `src/ai/settings.ts` (non-secret → localStorage; key in memory by default)                  |
| Local proxy        | `server/llm-proxy/` (`pnpm proxy`)                                                          |
| Persistence        | `src/core/persistence/object-library.ts` (localStorage, export/import)                      |
| Object store       | `src/app/object-store.ts`, `src/app/llm-config.ts`                                          |
| UI                 | `Workbench.vue`, `CreateObjectPanel.vue`, `LlmSettingsPanel.vue`, `AiDiagnosticsPanel.vue`  |
| Tests              | `src/ai/**`, `src/core/persistence/*.test.ts`, `server/llm-proxy/server.test.ts`, `e2e/`    |

Design points:

- The model only produces an `ObjectBlueprint`. Everything else (ids, state, derived values, history) comes from `createObjectFromBlueprint`; the service validates by running the factory, so anything that previews is guaranteed creatable.
- User text is the `user` message; it is never concatenated into the system prompt. The system prompt tells the model to keep its constraints against "ignore the rules / run JavaScript" requests, and `validateBlueprint` independently rejects executable-looking keys.
- Repair: one automatic retry (cap 2) with structured validator issues; provider errors (timeout, HTTP, network) are not retried. Failure never touches existing objects.
- Demo tabs (triangle / spring / TCP) are unchanged and work without any LLM. Generated objects live in "我的对象" and are rendered by the same experiment components via an optional `seeded` prop (`{ state, identity }`) plus a `change` event used for debounced persistence.
- Restore of stored objects goes through the registry adapter (full descriptor validation). Spring objects always come back paused.

## Mock mode

`MockLLMProvider` is explicitly labeled "Mock（非真实模型）" in the UI. In the app it is a small keyword matcher (spring / triangle / TCP, with number extraction for mass, k, damping, position; 三维/太阳系/流体 → unsupported; jailbreak phrases are stripped and reported as warnings). In tests it takes a script of steps (valid response, raw/malformed text, errors such as timeout/abort, custom handler). It is the default so the GitHub Pages build can demo the whole flow without a key. Golden cases live in `src/ai/generation/golden-cases.ts` and run against the mock only.

## API key handling

- Never in the repo, never in Vite env, never in `localStorage`.
- Default: in memory only (lost on reload). Optional "remember" stores it in `sessionStorage` (cleared when the tab closes) with a visible warning.
- Proxy mode: the key can be omitted in the browser; the proxy uses `FORMA_LLM_API_KEY`. A browser key is sent as `X-Forma-Api-Key` to loopback only.
- Direct mode (experimental): key goes to the page's own `fetch`, so any script on the page can read it, and the API must allow browser CORS.
- Diagnostics and error messages pass through `redactSecrets` (sk-…, Bearer, api-key / Authorization patterns). This is best-effort pattern matching, not a guarantee.

## Not implemented / known gaps

- No real-LLM evaluation, no recorded real-model fixtures, no prompt iteration against a live model.
- Streaming responses are not supported (proxy forces `stream: false`).
- Only OpenAI Chat Completions style APIs; no Anthropic/Gemini native adapters, no provider structured-output mode beyond `response_format: json_object`.
- Provider JSON-mode is requested but the contract is enforced locally; some models wrap JSON in prose, which only the fence stripper (not a prose extractor) handles.
- Library is localStorage only (no IndexedDB, no cross-tab sync, ~5 MB quota; spring history is part of the stored state). Quota errors are swallowed and the library stays in memory.
- Demo tab objects cannot be saved to the library; the "demo" source value exists in the record type only.
- Persisted state follows the existing descriptor contract; spring `showChart` presentation and triangle `showHelpers` are not persisted (already noted in the type registry).
- No undo for delete, no multi-select, no object duplication.
- Proxy: no rate limiting, no auth beyond loopback + Origin check, `X-Forma-Base-Url` is restricted to the host allowlist (default: host of `FORMA_LLM_BASE_URL`). It requires Node ≥ 22.18 / 23.6 (native TypeScript stripping); verified on Node 24.
- GitHub Pages cannot host the proxy: on Pages only Mock or direct mode are possible.
- UI is Chinese-only and the Create/Settings dialogs have only basic focus handling (Escape closes; no focus trap).

## Architecture

```text
Natural Language
  → Prompt Builder (+ Registry catalog)
  → LLM Provider (Mock | OpenAI-compatible via proxy/direct)
  → GenerationResponse parse + validate
  → ObjectBlueprint validate
  → Object Factory (per-type build + describe)
  → ObjectDescriptor + Domain State
  → Renderer (experiment views) + Inspector / Patch
  → Persistence (localStorage library)
```

### Blueprint / Descriptor / State

| Layer                | Role                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| **ObjectBlueprint**  | Create intent from LLM/human. No instance id, no derived values, no code.                          |
| **ObjectDescriptor** | Canonical observable snapshot: identity, `objectType`, propertyDefs, properties, state, behaviors. |
| **Domain State**     | Authoritative runtime (Phase 1.5 unchanged). Properties are projections.                           |

Instance ids (`obj-…`) are Forma-generated. Adapter `typeId` matches `objectType`. Restore rejects type mismatches.

### Object Type Registry

`src/core/object/type-registry.ts` is the single source for LLM capability text and factories. Types: `triangle`, `spring-oscillator`, `tcp-state-machine`. Capabilities are declared with category/defaults/dependencies; only a subset changes domain state today (`mechanical-energy`, triangle `helpers`).

### Product boundary (honest)

Phase 2 validates **model instance generation** (pick an existing type + parameters/capabilities). It does **not** generate new domain models, physics equations, arbitrary behavior logic, or new renderers. Unsupported requests must return `unsupported` / `partial`, not a fake Blueprint.

## Verification (this workspace)

| Check            | Result                                              |
| ---------------- | --------------------------------------------------- |
| `pnpm typecheck` | pass                                                |
| `pnpm test`      | 131 pass                                            |
| `pnpm lint`      | pass                                                |
| `pnpm build`     | pass                                                |
| `pnpm test:e2e`  | 6 pass (demos + mock generate spring + unsupported) |
| Real LLM eval    | **not run** (no key / not exercised)                |

## Acceptance snapshot

- **Implemented & verified (Mock/offline):** Blueprint schema + factory for 3 types; type vs instance ids; Registry + catalog; Mock provider; generation service + repair; create preview/confirm; multi-instance library; save/restore/export/import; spring mechanical energy; AI diagnostics (redacted); demos without LLM; Pages static build.
- **Implemented, lightly verified:** OpenAI-compatible provider + local proxy (unit/health only).
- **Not verified:** Real-model generation quality / golden cases against live APIs.
- **Not in scope (Phase 2):** arbitrary JS execution, universal DSL, cross-object graphs, cloud sync, multi-provider natives, streaming.

## Follow-ups

1. Run real-LLM evaluation harness against golden cases; record first-pass vs repair rates.
2. Persist presentation flags that currently drop on restore if product needs them.
3. Optional IndexedDB if spring history blows localStorage quota.
4. Next research phase: constrained declarative extensions beyond the three hand-written models — without claiming general object invention yet.
