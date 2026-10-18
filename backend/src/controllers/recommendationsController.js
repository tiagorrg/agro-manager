const { createRecommendationsService } = require('../services/recommendationsService');
exports.getAll = async (req, res) => {
  res.json(await createRecommendationsService({ db: req.app.locals.db }).list(req.query));
};
