export type CityId = "newyork" | "shibuya";

export const CITIES: Record<CityId, { label: string }> = {
  newyork: { label: "New York" },
  shibuya: { label: "Shibuya" },
};

export const CITY_IDS = Object.keys(CITIES) as CityId[];
export const DEFAULT_CITY: CityId = "newyork";
export const CITY_PARAM = "city";
export const CITY_STORAGE = "rocket-city";

export function parseCity(v: string | null | undefined): CityId | null {
  return v === "newyork" || v === "shibuya" ? v : null;
}
