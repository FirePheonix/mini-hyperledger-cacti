import { EventEmitter } from 'events';
import { BridgeEvent, BridgeEventType } from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('core:event-bus');

type BridgeEventHandler<T = Record<string, unknown>> = (event: BridgeEvent<T>) => void | Promise<void>;

class BridgeEventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
  }

  publish<T extends Record<string, unknown>>(event: BridgeEvent<T>): void {
    logger.debug({ eventType: event.type, correlationId: event.correlationId }, 'Publishing event');
    this.emit(event.type, event);
    this.emit('*', event);
  }

  subscribe<T extends Record<string, unknown>>(
    type: BridgeEventType | '*',
    handler: BridgeEventHandler<T>,
  ): () => void {
    const wrapped = (event: BridgeEvent<T>) => {
      Promise.resolve(handler(event)).catch((err: unknown) => {
        logger.error({ err, eventType: type }, 'Unhandled error in event handler');
      });
    };

    this.on(type, wrapped);
    return () => this.off(type, wrapped);
  }

  subscribeOnce<T extends Record<string, unknown>>(
    type: BridgeEventType,
    handler: BridgeEventHandler<T>,
  ): void {
    this.once(type, handler);
  }
}

export const eventBus = new BridgeEventBus();

export function createBridgeEvent<T extends Record<string, unknown>>(
  type: BridgeEventType,
  correlationId: string,
  payload: T,
): BridgeEvent<T> {
  return {
    type,
    timestamp: new Date().toISOString(),
    correlationId,
    payload,
  };
}
