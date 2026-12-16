const audit = require('../utils/audit');

const auditMiddleware = (action, entity) => async (req, _res, next) => {
  req.audit = () =>
    audit({
      actorId: req.user?.id,
      action,
      entity,
      entityId: req.params?.id,
      metadata: { body: req.body, query: req.query },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  next();
};

module.exports = auditMiddleware;
