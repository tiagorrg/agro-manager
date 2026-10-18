const { season: present } = require('../../presenters/referenceDataPresenter');
const seasons = require('../../repositories/seasonsRepository');
const { filterText, notFound } = require('./validation');
async function resolveReadSeason(client, seasonId) {
  filterText(seasonId, 'seasonId');
  if (seasonId !== undefined) {
    const season = await seasons.get(client, seasonId);
    if (!season) throw notFound();
    return present(season);
  }
  const row = (
    await client.query(
      'SELECT * FROM core.seasons ORDER BY date_end DESC, id ASC LIMIT 1',
    )
  ).rows[0];
  return row ? present(row) : null;
}
module.exports = { resolveReadSeason };
