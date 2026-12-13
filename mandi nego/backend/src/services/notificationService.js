const { Notification } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { emitToFarmer, emitToBuyer } = require('./realtimeHub');

async function createNotification({
  recipientRole,
  recipientBuyerId = null,
  negotiationId = null,
  dealId = null,
  type,
  title,
  message,
}) {
  const notif = await Notification.create({
    recipientRole,
    recipientBuyerId: recipientBuyerId || undefined,
    negotiationId: negotiationId || undefined,
    dealId: dealId || undefined,
    type,
    title,
    message,
  });

  const payload = notif.toObject();
  if (recipientRole === 'buyer' && recipientBuyerId) {
    emitToBuyer(recipientBuyerId, 'push_notification', payload);
  } else if (recipientRole === 'farmer') {
    emitToFarmer('push_notification', payload);
  }

  return notif;
}

async function listNotifications({ role, buyerId, includeArchived = false }) {
  const filter = {};
  if (role) filter.recipientRole = role;
  if (buyerId) filter.recipientBuyerId = buyerId;
  if (!includeArchived) filter.isArchived = false;

  const items = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  const unreadCount = items.filter((n) => !n.isRead && !n.isArchived).length;
  return { items, unreadCount };
}

async function markNotificationRead(id) {
  const updated = await Notification.findByIdAndUpdate(
    id,
    { $set: { isRead: true } },
    { new: true }
  ).lean();
  if (!updated) throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  return updated;
}

async function archiveNotification(id) {
  const updated = await Notification.findByIdAndUpdate(
    id,
    { $set: { isArchived: true, isRead: true } },
    { new: true }
  ).lean();
  if (!updated) throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  return updated;
}

module.exports = {
  createNotification,
  listNotifications,
  markNotificationRead,
  archiveNotification,
};
