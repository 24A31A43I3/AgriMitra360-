const { AuditLog } = require('../models');

async function recordAuditLog({
  actorId = 'system',
  actorRole = 'system',
  action,
  resourceType,
  resourceId = null,
  details = {},
  ipAddress = '',
}) {
  try {
    await AuditLog.create({
      actorId: String(actorId),
      actorRole: String(actorRole),
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : undefined,
      details,
      ipAddress,
    });
  } catch {
    // Non-blocking audit log write
  }
}

module.exports = { recordAuditLog };
