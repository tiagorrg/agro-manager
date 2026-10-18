const { createDashboardService } = require('../services/dashboardService');
exports.getSummary = async (req, res) => {
  res.json(await createDashboardService({ db: req.app.locals.db }).summary(req.query));
};
