import { buildCard } from "@/lib/card";
import { rectangle } from "@/lib/geo/polygon";
import type { Brief, Layout, LayoutElement, ParcelSources, Zoning } from "@/lib/types";

/** A 40 x 40 m parcel at a round origin with a road along the south boundary. */
export const squareSources = (over: Partial<ParcelSources> = {}): ParcelSources => ({
  id: "326201_1.0001.1", fetchedAt: "2026-12-27T00:00:00Z", region: "Test",
  polygon: [rectangle(20, 20, 40, 40, 0)], neighbours: [], buildings: [],
  landUse: [{ code: "dr", polygon: [rectangle(20, -5, 60, 10, 0)] }, { code: "R", polygon: [rectangle(20, 20, 40, 40, 0)] }],
  zones: [{ plan: "7", symbol: "1MN", description: "", polygon: [rectangle(20, 20, 80, 80, 0)] }],
  buildingLines: [{ plan: "7", kind: "nieprzekraczalna", points: [[-10, 6], [50, 6]] }],
  localPlans: [{ id: "7TEST", title: "Plan testowy", inForce: true, status: "", share: 1, documentUrl: null }],
  generalPlan: null, heights: [], failures: [], ...over,
});
export const squareCard = (over: Partial<ParcelSources> = {}) => buildCard(squareSources(over), true);

export const zoning = (over: Partial<Zoning["values"]> = {}): Zoning => ({
  origin: "local-plan", quotes: [], conditions: [], allowedBuildings: [], confirmed: true,
  values: { maxCoverage: 30, maxFloorAreaRatio: 0.9, minGreen: 40, maxHeight: 10, parkingPerDwelling: 1, parkingPer1000: 25, ...over },
});

export const brief: Brief = { buildingType: "dom", minArea: null, wishes: "" };

/** Meets every rule of the detached house skill on the square parcel. */
export const goodElements = (): LayoutElement[] => [
  { id: "house", kind: "building", label: "Dom", x: 24, y: 20, width: 12, depth: 10, rotation: 0, storeys: 2, height: 8, dwellings: 1, openings: ["front", "right", "back", "left"] },
  { id: "parking", kind: "parking", label: "Parking", x: 10, y: 13.5, width: 5, depth: 5, rotation: 0, spaces: 2 },
  { id: "drive", kind: "drive", label: "Podjazd", x: 10, y: 5.5, width: 4, depth: 11, rotation: 0 },
  { id: "path", kind: "path", label: "Dojście", x: 24, y: 7.5, width: 1.5, depth: 15, rotation: 0 },
  { id: "terrace", kind: "terrace", label: "Taras", x: 24, y: 27, width: 6, depth: 4, rotation: 0 },
];
export const layoutOf = (elements: LayoutElement[]): Layout => ({ name: "Test", priority: "", rationale: "", elements });
