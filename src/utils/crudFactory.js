const express = require('express');
const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('./asyncHandler');
const { success } = require('./apiResponse');
const validate = require('../middleware/validateMiddleware');
const authenticate = require('../middleware/authMiddleware');
const { authorizePermissions } = require('../middleware/roleMiddleware');
const { uuidParam } = require('../validators/common.validation');

const createController = (service, label) => ({
  list: asyncHandler(async (req, res) => {
    const result = await service.list(req.validated?.query || req.query);
    success(res, `${label} list fetched`, result);
  }),
  get: asyncHandler(async (req, res) => {
    const result = await service.get(req.params.id);
    success(res, `${label} fetched`, result);
  }),
  create: asyncHandler(async (req, res) => {
    const result = await service.create(req.body, req.user);
    if (req.audit) await req.audit();
    success(res, `${label} created`, result, StatusCodes.CREATED);
  }),
  update: asyncHandler(async (req, res) => {
    const result = await service.update(req.params.id, req.body, req.user);
    if (req.audit) await req.audit();
    success(res, `${label} updated`, result);
  }),
  remove: asyncHandler(async (req, res) => {
    await service.remove(req.params.id, req.user);
    if (req.audit) await req.audit();
    success(res, `${label} deleted`);
  }),
});

const createCrudRouter = ({ controller, validation, permissions }) => {
  const router = express.Router();
  router.use(authenticate);
  router.get('/', authorizePermissions(permissions.read), validate(validation.list), controller.list);
  router.get('/:id', authorizePermissions(permissions.read), validate(uuidParam), controller.get);
  router.post('/', authorizePermissions(permissions.create), validate(validation.create), controller.create);
  router.patch('/:id', authorizePermissions(permissions.update), validate(validation.update), controller.update);
  router.delete('/:id', authorizePermissions(permissions.delete), validate(uuidParam), controller.remove);
  return router;
};

module.exports = { createController, createCrudRouter };
