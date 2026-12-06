export {
  ObjectCapabilityCatalog,
  createCapabilityCatalog,
  getSharedCapabilityCatalog,
  resetSharedCapabilityCatalog,
  listFixtureDefinitions,
  capabilityOf,
  type CatalogEntry,
  type RegisterOptions,
  type CapabilityCatalogSnapshot,
} from "./catalog"
export {
  extractCapabilityFromDefinition,
  tryExtractCapability,
  type ExtractOptions,
  type ExtractResult,
} from "./extract"
export {
  extractPorts,
  inferPortsFromDefinition,
  bindExistsOnDefinition,
  stripInstanceSuffix,
  getKnownPortProfileIds,
} from "./ports"
export {
  retrieveCapabilities,
  formatRetrievalForPrompt,
} from "./retrieve"
export {
  resolveReuse,
  resolveReuseForPlannedObject,
  formatReuseReport,
  type ReuseNeed,
} from "./reuse"
export {
  validateCapabilityCatalog,
  isCapabilityStale,
  type CatalogValidationIssue,
  type CatalogValidationReport,
  type CatalogValidatable,
} from "./validate"
export type {
  ObjectCapability,
  CapabilityFeature,
  CapabilityPort,
  CapabilityParameter,
  CapabilitySource,
  CapabilitySearchQuery,
  CapabilitySearchResult,
  CompatibilityLevel,
  ReuseMatchKind,
  ReuseResolution,
} from "./types"
