const fields = require('./fieldsRepository');
const plantings = require('./plantingsRepository');
const operations = require('./operationsRepository');
const harvests = require('./harvestsRepository');
const crops = require('./cropsRepository');
const equipment = require('./equipmentRepository');
const {
  resolveReadSeason
} = require('../services/core/seasonResolver');
const {
  field
} = require('../presenters/fieldsPresenter');
const {
  operation
} = require('../presenters/operationsPresenter');
const {
  harvest
} = require('../presenters/harvestsPresenter');
const reference = require('../presenters/referenceDataPresenter');

// Caller owns one REPEATABLE READ READ ONLY transaction for the entire consumer.
async function loadSeasonContext(client, seasonId) {
  const season = await resolveReadSeason(client, seasonId);
  const selectedId = season?.id ?? null;
  return {
    season,
    fields: (await fields.listForSeason(client, selectedId)).map(row => field(row, selectedId)),
    plantings: season ? (await plantings.list(client, {
      seasonId: selectedId
    })).map(reference.planting) : [],
    operations: season ? (await operations.list(client, {
      seasonId: selectedId
    })).map(row => operation(row)) : [],
    harvests: season ? (await harvests.list(client, {
      seasonId: selectedId
    })).map(row => harvest(row)) : [],
    crops: (await crops.list(client)).map(reference.crop),
    equipment: (await equipment.list(client)).map(reference.equipment)
  };
}
async function loadHarvestHistory(client, season) {
  if (!season) return [];
  return (await client.query(`SELECT EXTRACT(YEAR FROM s.date_end)::int AS year, SUM(h.gross_t) AS total_gross
    FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id
    JOIN core.seasons s ON s.id=p.season_id WHERE s.date_end <= $1
    GROUP BY EXTRACT(YEAR FROM s.date_end) ORDER BY year`, [season.dateEnd])).rows.map(row => ({
    year: row.year,
    totalGross: Number(row.total_gross)
  }));
}
module.exports = {
  loadSeasonContext,
  loadHarvestHistory
};
