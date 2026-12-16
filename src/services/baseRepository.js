const buildSearchWhere = (search, fields) => {
  if (!search || !fields?.length) return {};
  return {
    OR: fields.map((field) => ({
      [field]: { contains: search, mode: 'insensitive' },
    })),
  };
};

class BaseRepository {
  constructor(model, options = {}) {
    this.model = model;
    this.searchFields = options.searchFields || [];
    this.defaultInclude = options.defaultInclude;
    this.softDelete = options.softDelete !== false;
  }

  async list({ page = 1, limit = 20, search, where = {}, orderBy = { createdAt: 'desc' } }) {
    const skip = (page - 1) * limit;
    const filters = {
      ...where,
      ...(this.softDelete ? { deletedAt: null } : {}),
      ...buildSearchWhere(search, this.searchFields),
    };

    const [items, total] = await Promise.all([
      this.model.findMany({ where: filters, skip, take: limit, orderBy, include: this.defaultInclude }),
      this.model.count({ where: filters }),
    ]);

    return { items, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  findById(id) {
    return this.model.findFirst({
      where: { id, ...(this.softDelete ? { deletedAt: null } : {}) },
      include: this.defaultInclude,
    });
  }

  create(data) {
    return this.model.create({ data, include: this.defaultInclude });
  }

  update(id, data) {
    return this.model.update({ where: { id }, data, include: this.defaultInclude });
  }

  remove(id) {
    if (this.softDelete) return this.model.update({ where: { id }, data: { deletedAt: new Date() } });
    return this.model.delete({ where: { id } });
  }
}

module.exports = BaseRepository;
