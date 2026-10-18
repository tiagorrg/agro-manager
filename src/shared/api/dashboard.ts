import { apiClient, withSeason } from "./client";

export interface CropDistribution {
  crop: string;
  area: number;
  percentage: number;
}

export interface RecentOperation {
  id: string;
  fieldId: string;
  fieldName: string | null;
  date: string;
  type: string;
  status: "Факт" | "План";
}

export interface YieldByYear {
  year: number;
  totalGross: number;
}

export interface DashboardData {
  totalArea: number;
  areaTrend: number | null;
  seasonHarvest: number;
  hasSeasonHarvestData: boolean;
  activeFields: number;
  harvestForecast: number;
  harvestTrend: number | null;
  completedOpsPercent: number;
  completedOps: number;
  totalOps: number;
  cropsDistribution: CropDistribution[];
  recentOperations: RecentOperation[];
  yieldByYear: YieldByYear[];
}

export const fetchDashboard = (seasonId?: string) => apiClient.get<DashboardData>(withSeason("/dashboard", seasonId));
