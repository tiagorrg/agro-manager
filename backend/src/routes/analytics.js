const router = require('express').Router();
const controller = require('../controllers/analyticsController');
router.get('/status', controller.getStatus);
router.post('/refresh', controller.refresh);
router.get('/cube', controller.getCube);
router.get('/facts', controller.getFacts);
module.exports = router;
