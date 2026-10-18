const express = require('express');
const router = express.Router();
const harvestsController = require('../controllers/harvestsController');

router.get('/', harvestsController.getAll);

router.put('/:id', harvestsController.update);
router.delete('/:id', harvestsController.remove);
router.post('/', harvestsController.create);
router.get('/:id', harvestsController.getById);
module.exports = router;
