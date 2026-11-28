const AdminAuditLog = require('../models/AdminAuditLog');
const { isAdminUser } = require('./auth');

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

function actionOf(method) {
  switch (method) {
    case 'POST':
      return 'create';
    case 'PUT':
    case 'PATCH':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      return method.toLowerCase();
  }
}

// 异步写审计日志：失败只打日志，不影响主流程
function writeAudit(req, targetType, body) {
  const targetId =
    (req.params && req.params.id) ||
    (body && (body._id || body.id || body.schoolId)) ||
    '';
  AdminAuditLog.create({
    actorId: req.user._id,
    actorName: req.user.username || '',
    actorRole: req.user.role || (req.user.isAdmin ? 'admin' : 'user'),
    schoolId: req.schoolId || req.user.schoolId || undefined,
    action: actionOf(req.method),
    targetType,
    targetId: targetId ? String(targetId) : '',
    detail: { method: req.method, path: req.originalUrl },
    ip: req.ip || ''
  }).catch((err) => console.warn('[audit] 写入失败:', err.message));
}

// 挂在路由前缀上：只记录管理员发起的写操作
function auditWrites(targetType) {
  return (req, res, next) => {
    if (!WRITE_METHODS.includes(req.method) || !isAdminUser(req.user)) return next();
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode < 400) writeAudit(req, targetType, body);
      return originalJson(body);
    };
    next();
  };
}

module.exports = { auditWrites, writeAudit };
