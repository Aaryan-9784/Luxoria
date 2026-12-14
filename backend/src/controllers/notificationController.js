import Notification from '../models/Notification.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../middleware/asyncHandler.js';
import eventBus from '../utils/eventBus.js';

/**
 * @desc    Get notifications
 * @route   GET /api/notifications
 * @access  Protected
 */
export const getNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ recipient: req.user._id })
    .sort('-createdAt')
    .limit(50);

  const unreadCount = await Notification.countDocuments({
    recipient: req.user._id,
    isRead: false,
  });

  ApiResponse.success(res, { notifications, unreadCount });
});

/**
 * @desc    Mark notification as read
 * @route   PUT /api/notifications/:id/read
 * @access  Protected
 */
export const markAsRead = asyncHandler(async (req, res) => {
  await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { isRead: true }
  );

  ApiResponse.success(res, null, 'Marked as read');
});

/**
 * @desc    Mark all as read
 * @route   PUT /api/notifications/read-all
 * @access  Protected
 */
export const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { recipient: req.user._id, isRead: false },
    { isRead: true }
  );

  ApiResponse.success(res, null, 'All notifications marked as read');
});

/**
 * @desc    Delete a single notification
 * @route   DELETE /api/notifications/:id
 * @access  Protected
 */
export const deleteNotification = asyncHandler(async (req, res) => {
  await Notification.findOneAndDelete({
    _id: req.params.id,
    recipient: req.user._id,
  });

  ApiResponse.success(res, null, 'Notification deleted');
});

/**
 * @desc    Delete all notifications for the current user
 * @route   DELETE /api/notifications
 * @access  Protected
 */
export const deleteAllNotifications = asyncHandler(async (req, res) => {
  await Notification.deleteMany({ recipient: req.user._id });

  ApiResponse.success(res, null, 'All notifications deleted');
});

/**
 * @desc    Stream notifications via SSE
 * @route   GET /api/notifications/stream
 * @access  Protected
 */
export const streamNotifications = asyncHandler(async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'Notification stream connected' })}\n\n`);

  const userId = req.user._id.toString();
  const onNotification = (notification) => {
    res.write(`data: ${JSON.stringify({ type: 'notification', notification })}\n\n`);
  };

  eventBus.on(`notify:${userId}`, onNotification);

  const intervalId = setInterval(() => {
    res.write(': keep-alive\n\n');
  }, 30000);

  req.on('close', () => {
    clearInterval(intervalId);
    eventBus.off(`notify:${userId}`, onNotification);
  });
});
