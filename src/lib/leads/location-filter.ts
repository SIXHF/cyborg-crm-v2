import { sql, or, type SQL } from "drizzle-orm";
import { leads } from "@/lib/db/schema";

// Location filters for the leads list + export.
//
// Each filter hits exactly one indexed expression (see scripts/ensure-indexes.js):
//   state → lower(state) = ...          idx_leads_state_lower
//   city  → lower(city) LIKE 'prefix%'  idx_leads_city_lower (text_pattern_ops)
//   zip   → zip LIKE 'prefix%'          idx_leads_zip        (varchar_pattern_ops)
// No leading wildcards — those would force a sequential scan on 20M rows.
//
// Every field accepts a comma-separated list ("CA, TX" / "90210, 10001").

const MAX_VALUES = 20;

const US_STATES: Record<string, string> = {
  AL: "alabama", AK: "alaska", AZ: "arizona", AR: "arkansas", CA: "california",
  CO: "colorado", CT: "connecticut", DE: "delaware", DC: "district of columbia",
  FL: "florida", GA: "georgia", HI: "hawaii", ID: "idaho", IL: "illinois",
  IN: "indiana", IA: "iowa", KS: "kansas", KY: "kentucky", LA: "louisiana",
  ME: "maine", MD: "maryland", MA: "massachusetts", MI: "michigan",
  MN: "minnesota", MS: "mississippi", MO: "missouri", MT: "montana",
  NE: "nebraska", NV: "nevada", NH: "new hampshire", NJ: "new jersey",
  NM: "new mexico", NY: "new york", NC: "north carolina", ND: "north dakota",
  OH: "ohio", OK: "oklahoma", OR: "oregon", PA: "pennsylvania",
  RI: "rhode island", SC: "south carolina", SD: "south dakota", TN: "tennessee",
  TX: "texas", UT: "utah", VT: "vermont", VA: "virginia", WA: "washington",
  WV: "west virginia", WI: "wisconsin", WY: "wyoming", PR: "puerto rico",
};
const NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name, code.toLowerCase()])
);

function splitList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const v = part.trim().replace(/\s+/g, " ");
    if (v) seen.add(v);
    if (seen.size >= MAX_VALUES) break;
  }
  return [...seen];
}

// Escape LIKE metacharacters so user input is always treated literally
function likePrefix(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&") + "%";
}

function anyOf(parts: SQL[]): SQL | undefined {
  if (parts.length === 0) return undefined;
  return parts.length === 1 ? parts[0] : or(...parts);
}

export interface LocationFilterInput {
  state?: string | null;
  city?: string | null;
  zip?: string | null;
}

export function hasLocationFilter(input: LocationFilterInput): boolean {
  return buildLocationConditions(input).length > 0;
}

export function buildLocationConditions(input: LocationFilterInput): SQL[] {
  const conditions: SQL[] = [];

  // State: exact, case-insensitive. Imported data mixes "CA" and "California",
  // so a recognised US state matches both spellings.
  const states = new Set<string>();
  for (const s of splitList(input.state).map((v) => v.toLowerCase())) {
    states.add(s);
    const fullName = US_STATES[s.toUpperCase()];
    if (fullName) states.add(fullName);
    const code = NAME_TO_CODE[s];
    if (code) states.add(code);
  }
  if (states.size > 0) {
    const list = sql.join([...states].map((s) => sql`${s}`), sql`, `);
    conditions.push(sql`lower(${leads.state}) IN (${list})`);
  }

  // City: case-insensitive prefix (min 2 chars)
  const cities = splitList(input.city).map((c) => c.toLowerCase()).filter((c) => c.length >= 2);
  const cityCond = anyOf(cities.map((c) => sql`lower(${leads.city}) LIKE ${likePrefix(c)}`));
  if (cityCond) conditions.push(cityCond);

  // ZIP: prefix (min 3 chars) — "902" matches 90210, "90210" also matches ZIP+4
  const zips = splitList(input.zip).filter((z) => z.length >= 3);
  const zipCond = anyOf(zips.map((z) => sql`${leads.zip} LIKE ${likePrefix(z)}`));
  if (zipCond) conditions.push(zipCond);

  return conditions;
}
