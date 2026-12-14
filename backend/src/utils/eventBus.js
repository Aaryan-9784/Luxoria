import { EventEmitter } from 'events';

class AppEventBus extends EventEmitter {}

const eventBus = new AppEventBus();
eventBus.setMaxListeners(200);

export const emitNotification = (recipientId, notification) => {
  if (!recipientId) return;
  eventBus.emit(`notify:${recipientId.toString()}`, notification);
};

export default eventBus;
