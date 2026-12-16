const express = require('express');
const controller = require('./recruitment.controller');
const validation = require('./recruitment.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, requireRoles('admin', 'hr'));
router.get('/jobs', controller.listJobs);
router.post('/jobs', validate(validation.createJob), controller.createJob);
router.get('/candidates', validate(validation.listCandidates), controller.listCandidates);
router.post('/candidates', validate(validation.createCandidate), controller.createCandidate);
router.patch('/candidates/:id/stage', validate(validation.updateCandidateStage), controller.updateCandidateStage);

module.exports = router;
