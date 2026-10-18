import {apiClient} from './client';
import {fetchCube, fetchAnalyticsFacts, fetchAnalyticsStatus, refreshAnalytics} from './analytics';
jest.mock('./client',() => ({apiClient:{get:jest.fn(),post:jest.fn()}}));
test('cube encodes scalar IDs and omits empty grouping and filters',() => {
  fetchCube({groupBy:['season','crop'],filters:{seasonId:'сезон+&"',fieldId:'поле 1'}});
  const path = (apiClient.get as jest.Mock).mock.calls[0][0];
  const url = new URL(path,'http://localhost');
  expect(url.searchParams.get('groupBy')).toBe('season,crop');
  expect(url.searchParams.get('seasonId')).toBe('сезон+&"');
  expect(url.searchParams.get('fieldId')).toBe('поле 1');
  fetchCube(); expect(apiClient.get).toHaveBeenLastCalledWith('/analytics/cube');
  fetchAnalyticsFacts({dateFrom:'2026-01-01'});
  expect(apiClient.get).toHaveBeenLastCalledWith('/analytics/facts?dateFrom=2026-01-01');
  fetchAnalyticsStatus(); expect(apiClient.get).toHaveBeenLastCalledWith('/analytics/status');
  refreshAnalytics(); expect(apiClient.post).toHaveBeenCalledWith('/analytics/refresh',{});
});
