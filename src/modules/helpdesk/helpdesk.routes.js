const express = require('express');
const controller = require('./helpdesk.controller');
const validation = require('./helpdesk.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/tickets', controller.listTickets);
router.post('/tickets', validate(validation.createTicket), controller.createTicket);
router.patch('/tickets/:id', requireRoles('admin', 'hr', 'manager'), validate(validation.updateTicket), controller.updateTicket);

module.exports = router;
