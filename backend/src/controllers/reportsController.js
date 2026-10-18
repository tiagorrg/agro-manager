const { createReportsService } = require('../services/reportsService');
exports.getReports = async (req, res) => {
  res.json(await createReportsService({ db: req.app.locals.db }).getReports(req.query));
};
