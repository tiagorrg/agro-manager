const router = require('express').Router();
const controller = require('../controllers/dataExchangeController');
router.get('/export', controller.exportXml);
router.post('/import', controller.readXmlBody, controller.importXml);
module.exports = router;
