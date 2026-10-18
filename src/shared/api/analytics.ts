import { apiClient } from './client';
export type Dimension = 'field' | 'crop' | 'season' | 'date' | 'month';
export interface AnalyticsFilters {fieldId?:string; cropId?:string; seasonId?:string; dateFrom?:string; dateTo?:string}
export interface RefreshResult {id:string; completedAt:string; factsCount:number; grossHarvest:number}
export interface CubeRow {
  fieldId?:string; fieldName?:string; cropId?:string; cropName?:string; seasonId?:string; seasonName?:string;
  date?:string; month?:string; grossHarvest:number; harvestedArea:number; yield:number|null;
}
export interface CubeResult {snapshot:RefreshResult|null; rows:CubeRow[]}
export interface HarvestFactDto {
  id:string; plantingId:string; fieldId:string; fieldName:string; cropId:string; cropName:string; cropCode:string;
  seasonId:string; seasonName:string; date:string; grossHarvest:number; harvestedArea:number;
}
export interface FactsResult {snapshot:RefreshResult|null; facts:HarvestFactDto[]}
function query(filters:AnalyticsFilters, groupBy:Dimension[] = []) {
  const params = new URLSearchParams();
  if (groupBy.length) params.set('groupBy',groupBy.join(','));
  for (const key of ['fieldId','cropId','seasonId','dateFrom','dateTo'] as const) {
    const value = filters[key]; if (value) params.set(key,value);
  }
  const suffix = params.toString(); return suffix ? `?${suffix}` : '';
}
export const fetchAnalyticsStatus = () => apiClient.get<RefreshResult|null>('/analytics/status');
export const refreshAnalytics = () => apiClient.post<RefreshResult>('/analytics/refresh',{});
export const fetchCube = ({groupBy = [],filters = {}}:{groupBy?:Dimension[];filters?:AnalyticsFilters} = {}) => apiClient.get<CubeResult>('/analytics/cube'+query(filters,groupBy));
export const fetchAnalyticsFacts = (filters:AnalyticsFilters = {}) => apiClient.get<FactsResult>('/analytics/facts'+query(filters));
