import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { AuthProvider } from '../features/auth';
import type { Harvest } from '../entities/harvest/types';
import HarvestList from './HarvestList';

const harvest: Harvest = {
  id: 'row', plantingId: 'p', seasonId: 's', fieldId: 'f', cropId: 'c',
  date: '2034-07-01', grossHarvest: 583.2, harvestedArea: 120.5,
  yield: 48.39834024896266, grainQuality: null,
  field: { id: 'f', name: 'Поле', area: 120.5, cadastralNumber: null,
    seasonId: 's', planting: null, currentCrop: null, coordinates: null },
  crop: { id: 'c', name: 'Пшеница', code: 'W', vegetationPeriod: 200, plannedYield: null },
};

test('harvest quantities use Russian decimals without changing numeric values', () => {
  render(<AuthProvider><HarvestList harvests={[harvest]} /></AuthProvider>);
  expect(screen.getByTestId('harvest-row')).toHaveTextContent('583,2 т · 120,5 га · 48,3983 ц/га');
  expect(harvest.grossHarvest).toBe(583.2);
  expect(harvest.harvestedArea).toBe(120.5);
});

test('registered zero harvest stays numeric and absence stays an empty state', () => {
  const { rerender } = render(<AuthProvider><HarvestList harvests={[{ ...harvest, grossHarvest: 0, yield: 0 }]} /></AuthProvider>);
  expect(screen.getByTestId('harvest-row')).toHaveTextContent('0 т · 120,5 га · 0 ц/га');
  rerender(<AuthProvider><HarvestList harvests={[]} /></AuthProvider>);
  expect(screen.getByText('Нет зарегистрированных сборов')).toBeVisible();
  expect(screen.queryByTestId('harvest-row')).not.toBeInTheDocument();
});
