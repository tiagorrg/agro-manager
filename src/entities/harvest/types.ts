export interface Harvest {
  id: string;
  plantingId: string;
  seasonId: string;
  harvestedArea: number; // га
  field: import("../field/types").Field;
  crop: import("../crop/types").Crop;
  fieldId: string;
  date: string;               // ISO date (дата уборки)
  cropId: string;
  grossHarvest: number;       // т (валовый сбор)
  yield: number;              // ц/га (урожайность)
  grainQuality: string | null;
}
