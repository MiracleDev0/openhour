import "server-only";

const DEFAULT_ZONE = "Africa/Lagos";

/** Every IANA zone the server knows, with Lagos first. */
export function timeZoneOptions(): string[] {
  const all = Intl.supportedValuesOf("timeZone");
  return [DEFAULT_ZONE, ...all.filter((z) => z !== DEFAULT_ZONE)];
}
