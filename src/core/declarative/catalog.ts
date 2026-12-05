import { FUNCTION_ARITY } from "./expression"
import { LIMITS, RESERVED_KEYS, SYSTEM_EVENTS } from "./limits"
import { SVG_ATTRS, SVG_STYLE_PROPS } from "./svg/validate"
import { SVG_ELEMENTS } from "./svg/types"
import { ARITH_OPS, COMPARE_OPS, LOGIC_OPS, MATH_FUNCTIONS, UNARY_OPS } from "./types"

/**
 * Capability text for LLM prompts, generated from the real limits and whitelists so it can
 * never drift from what the validator enforces. Edit the source constants, not this text.
 */
export function buildDeclarativeCatalog(): string {
  const fn = MATH_FUNCTIONS.map((name) => {
    const [min, max] = FUNCTION_ARITY[name]
    return `${name}/${min === max ? min : `${min}..${max}`}`
  }).join(", ")

  return [
    "## declarative objects (DeclarativeObjectDefinition, schemaVersion 1)",
    "A definition is pure JSON data interpreted by a shared runtime: no code, no markup strings.",
    "Top-level fields: schemaVersion, definitionId, metadata{name,description,category?}, parameters[], variables[],",
    "states[{id,label}], initial{state,variables,parameters?,running?}, computed[{key,type,label?,expr}],",
    "events[{id,label}], transitions[{id?,from,event,to,when?,actions?}], behaviors[{id,label,event}],",
    "timers?[{id,event,after?|every?,while?,pauseAware?}], presentation{scene}.",
    "",
    "limits:",
    `- states <= ${LIMITS.maxStates}, parameters <= ${LIMITS.maxParameters}, variables <= ${LIMITS.maxVariables}, computed <= ${LIMITS.maxComputed}`,
    `- events <= ${LIMITS.maxEvents}, transitions <= ${LIMITS.maxTransitions}, behaviors <= ${LIMITS.maxBehaviors}, timers <= ${LIMITS.maxTimers}`,
    `- actions per transition <= ${LIMITS.maxActionsPerTransition}; emit chains are depth-limited to ${LIMITS.maxEmitDepth}`,
    `- expression: <= ${LIMITS.maxAstNodes} nodes, depth <= ${LIMITS.maxAstDepth}`,
    `- scene: <= ${LIMITS.maxSvgNodes} nodes, depth <= ${LIMITS.maxSvgDepth}`,
    `- any string <= ${LIMITS.maxStringLength} chars; whole definition <= ${Math.round(LIMITS.maxDefinitionBytes / 1000)} KB`,
    "",
    "keys: parameters, variables and computed share one identifier namespace (letters/digits/_).",
    `reserved keys (do not declare): ${RESERVED_KEYS.join(", ")}`,
    "types: number | string | boolean. Parameters may set min/max/unit/writable (writable numbers need min and max).",
    "",
    "expressions (JSON AST, evaluated without eval):",
    '- { "op": "const", "value": number|string|boolean }, { "op": "var", "name": string }',
    `- arithmetic { op, args[] }: ${ARITH_OPS.join(", ")} (sub/div/mod take exactly 2 args)`,
    `- unary { op, arg }: ${UNARY_OPS.join(", ")}`,
    `- compare { op, left, right }: ${COMPARE_OPS.join(", ")} (gt/gte/lt/lte need two numbers or two strings)`,
    `- logic { op, args[] }: ${LOGIC_OPS.join(", ")} (booleans only, short-circuit)`,
    '- { "op": "if", "cond", "then", "else" }',
    `- { "op": "call", "name", "args" } with name in ${fn}`,
    "- division by zero and non-finite results are errors (the transition is rejected, state unchanged).",
    `- variables in scope: parameters, variables, computed keys, currentState (string), running (boolean), elapsedInState (seconds in current state).`,
    "",
    "actions (on transitions): set{path,value}, inc/dec{path,by?}, emit{event}, reset{}.",
    "- path must be a declared variable (actions cannot write parameters or computed values).",
    "- actions run on a draft; the whole transition commits atomically or not at all. emit events are dispatched after commit.",
    "",
    "events / behaviors / timers:",
    "- transitions match current state + event in declaration order; the first true `when` wins.",
    `- behaviors map an Inspector button to an event; they may also use system events: ${SYSTEM_EVENTS.join(", ")} (pause, resume, reset).`,
    "- timers `after`: seconds since entering a state (one-shot per state entry); `every`: periodic seconds.",
    "  `while` gates a timer; timers fire declared events through normal dispatch and only advance while running.",
    "",
    "presentation.scene (SvgNode tree):",
    `- elements: ${SVG_ELEMENTS.join(", ")} (root must be svg; only text/g/svg may have children; text holds tspan only)`,
    `- attrs/bindings keys: ${SVG_ATTRS.join(", ")}`,
    `- style / "style.<prop>" bindings: ${SVG_STYLE_PROPS.join(", ")}`,
    "- node: { type, attrs?, style?, bindings?{attr: expr}, when?: expr, on?{click: eventId}, children?, text?: string|expr }",
    "- forbidden: script, foreignObject, image, style tags, on* handlers, href, url(), javascript: values.",
  ].join("\n")
}

/** Alias used by the prompt builder. */
export const buildDeclarativeCapabilityCatalog = buildDeclarativeCatalog

/**
 * Minimal valid definition shown to the model as a shape example (validated by a unit test).
 * A two-state toggle lamp: deliberately unrelated to the traffic light fixture.
 */
export const DECLARATIVE_EXAMPLE_DEFINITION = {
  schemaVersion: 1,
  definitionId: "toggle-lamp",
  metadata: { name: "开关灯", description: "点击切换开/关的灯。" },
  parameters: [],
  variables: [{ key: "switches", type: "number", label: "切换次数" }],
  states: [
    { id: "off", label: "关" },
    { id: "on", label: "开" },
  ],
  initial: { state: "off", variables: { switches: 0 } },
  computed: [],
  events: [{ id: "toggle", label: "切换" }],
  transitions: [
    { from: "off", event: "toggle", to: "on", actions: [{ op: "inc", path: "switches" }] },
    { from: "on", event: "toggle", to: "off", actions: [{ op: "inc", path: "switches" }] },
  ],
  behaviors: [{ id: "toggle", label: "切换", event: "toggle" }],
  presentation: {
    scene: {
      type: "svg",
      attrs: { viewBox: "0 0 100 100", width: 100, height: 100 },
      children: [
        {
          type: "circle",
          attrs: { cx: 50, cy: 50, r: 30 },
          bindings: {
            fill: {
              op: "if",
              cond: {
                op: "eq",
                left: { op: "var", name: "currentState" },
                right: { op: "const", value: "on" },
              },
              then: { op: "const", value: "#f5c542" },
              else: { op: "const", value: "#444444" },
            },
          },
          on: { click: "toggle" },
        },
      ],
    },
  },
} as const
