const router = require('express').Router();
router.get('/', require('../controllers/operationTypesController').getAll);
module.exports = router;
