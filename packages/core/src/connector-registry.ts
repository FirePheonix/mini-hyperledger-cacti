import { ILedgerConnector, ConnectorNotFoundError, ConnectorStatus } from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('core:connector-registry');

export class ConnectorRegistry {
  private readonly connectors = new Map<string, ILedgerConnector>();

  register(connector: ILedgerConnector): void {
    if (this.connectors.has(connector.ledgerId)) {
      logger.warn({ ledgerId: connector.ledgerId }, 'Overwriting existing connector registration');
    }
    this.connectors.set(connector.ledgerId, connector);
    logger.info({ ledgerId: connector.ledgerId, type: connector.ledgerType }, 'Connector registered');
  }

  get(ledgerId: string): ILedgerConnector {
    const connector = this.connectors.get(ledgerId);
    if (!connector) {
      throw new ConnectorNotFoundError(ledgerId);
    }
    return connector;
  }

  has(ledgerId: string): boolean {
    return this.connectors.has(ledgerId);
  }

  getAll(): ILedgerConnector[] {
    return [...this.connectors.values()];
  }

  getLedgerIds(): string[] {
    return [...this.connectors.keys()];
  }

  getAllStatuses(): ConnectorStatus[] {
    return this.getAll().map((c) => c.getStatus());
  }

  async connectAll(): Promise<void> {
    const connectors = this.getAll();
    await Promise.all(
      connectors.map(async (c) => {
        try {
          await c.connect();
          logger.info({ ledgerId: c.ledgerId }, 'Connector connected');
        } catch (err) {
          logger.error({ err, ledgerId: c.ledgerId }, 'Failed to connect connector');
        }
      }),
    );
  }

  async disconnectAll(): Promise<void> {
    const connectors = this.getAll();
    await Promise.all(
      connectors.map(async (c) => {
        try {
          await c.disconnect();
          logger.info({ ledgerId: c.ledgerId }, 'Connector disconnected');
        } catch (err) {
          logger.error({ err, ledgerId: c.ledgerId }, 'Failed to disconnect connector');
        }
      }),
    );
  }

  unregister(ledgerId: string): boolean {
    return this.connectors.delete(ledgerId);
  }

  clear(): void {
    this.connectors.clear();
  }
}

export const connectorRegistry = new ConnectorRegistry();
