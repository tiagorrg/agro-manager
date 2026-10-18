const { getStatus, queryCube, queryFacts } = require('../services/analytics/queryService');
const { refreshAnalytics } = require('../services/analytics/refreshService');
const { invalid } = require('../services/core/validation');

function filtersFromQuery(query, allowGrouping = false) {
  const filters = { ...query };
  let groupBy = [];
  if (allowGrouping && Object.hasOwn(filters, 'groupBy')) {
    if (typeof filters.groupBy !== 'string' || !filters.groupBy) throw invalid('Некорректная группировка');
    groupBy = filters.groupBy.split(',');
    delete filters.groupBy;
  }
  return { filters, groupBy };
}
function assertNoParameters(req) {
  if (Object.keys(req.query).length || (req.body !== undefined &&
      (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length))) {
    throw invalid('Этот запрос не принимает параметры');
  }
}
exports.getStatus = async (req, res) => {
  assertNoParameters(req);
  res.json(await getStatus(req.app.locals.db));
};
exports.refresh = async (req, res) => {
  assertNoParameters(req);
  res.json(await refreshAnalytics(req.app.locals.db));
};
exports.getCube = async (req, res) => {
  res.json(await queryCube(req.app.locals.db, filtersFromQuery(req.query, true)));
};
exports.getFacts = async (req, res) => {
  res.json(await queryFacts(req.app.locals.db, filtersFromQuery(req.query).filters));
};
