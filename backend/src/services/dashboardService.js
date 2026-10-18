const {
  loadSeasonContext,
  loadHarvestHistory
} = require('../repositories/seasonConsumersRepository');
const round = value => Number(value.toFixed(1));
function createDashboardService({
  db
}) {
  return {
    summary: (filter = {}) => db.withTransaction(async client => {
      const context = await loadSeasonContext(client, filter.seasonId);
      const {
        fields,
        plantings,
        operations,
        harvests,
        season
      } = context;
      const totalArea = fields.reduce((sum, field) => sum + field.area, 0);
      const cropNames = new Map(context.crops.map(crop => [crop.id, crop.name]));
      const distribution = new Map();
      for (const planting of plantings) {
        const name = cropNames.get(planting.cropId);
        distribution.set(name, (distribution.get(name) || 0) + planting.area);
      }
      const unplanted = Math.max(0, totalArea - plantings.reduce((sum, planting) => sum + planting.area, 0));
      if (unplanted > 0) distribution.set('Не засеяно', unplanted);
      const cropsDistribution = [...distribution].map(([crop, area]) => ({
        crop,
        area: round(area),
        percentage: totalArea ? round(area / totalArea * 100) : 0
      }));
      const yieldByYear = (await loadHarvestHistory(client, season)).map(row => ({
        ...row,
        totalGross: round(row.totalGross)
      }));
      const last = yieldByYear.at(-1),
        previous = yieldByYear.at(-2);
      const completedOps = operations.filter(op => op.calendarStatus === 'Выполнено').length;
      return {
        totalArea: round(totalArea),
        areaTrend: null,
        activeFields: new Set(plantings.map(planting => planting.fieldId)).size,
        seasonHarvest: round(harvests.reduce((sum, harvest) => sum + harvest.grossHarvest, 0)),
        hasSeasonHarvestData: harvests.length > 0,
        // Compatibility key: this is the last known historical collection, not a prediction.
        harvestForecast: last?.totalGross ?? 0,
        harvestTrend: previous?.totalGross ? round((last.totalGross - previous.totalGross) / previous.totalGross * 100) : null,
        completedOpsPercent: operations.length ? round(completedOps / operations.length * 100) : 0,
        completedOps,
        totalOps: operations.length,
        cropsDistribution,
        recentOperations: [...operations].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 5).map(op => ({
          ...op,
          fieldName: op.field.name
        })),
        yieldByYear
      };
    }, {
      isolation: 'REPEATABLE READ READ ONLY'
    })
  };
}
module.exports = {
  createDashboardService
};
