export interface Planting {
  id: string;
  fieldId: string;
  seasonId: string;
  cropId: string;
  area: number;
  plannedYield: number | null;
}
