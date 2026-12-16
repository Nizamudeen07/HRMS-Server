const { StatusCodes } = require('http-status-codes');
const AppError = require('../utils/AppError');

class BaseService {
  constructor(repository, entityName) {
    this.repository = repository;
    this.entityName = entityName;
  }

  list(payload) {
    return this.repository.list(payload);
  }

  async get(id) {
    const item = await this.repository.findById(id);
    if (!item) throw new AppError(`${this.entityName} not found`, StatusCodes.NOT_FOUND);
    return item;
  }

  create(data) {
    return this.repository.create(data);
  }

  async update(id, data) {
    await this.get(id);
    return this.repository.update(id, data);
  }

  async remove(id) {
    await this.get(id);
    return this.repository.remove(id);
  }
}

module.exports = BaseService;
