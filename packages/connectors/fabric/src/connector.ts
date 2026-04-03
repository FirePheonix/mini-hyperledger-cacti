import { v4 as uuidv4 } from 'uuid';
import {
  ILedgerConnector,
  LedgerType,
  Asset,
  LockAssetParams,
  LockReceipt,
  UnlockAssetParams,
  MintParams,
  MintReceipt,
  BurnParams,
  ConnectorStatus,
  TransactionProof,
  LedgerEvent,
  EventHandler,
  AssetLockedError,
  AssetNotFoundError,
  ConnectorError,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';
import { FabricWorldState, FabricAssetRecord } from './world-state';

const logger = createLogger('connector:fabric');

export interface FabricConnectorOptions {
  ledgerId: string;
  organizationMSP?: string;
  initialAssets?: Array<{ id: string; type: string; owner: string; value: string }>;
}

export class FabricConnector implements ILedgerConnector {
  readonly ledgerId: string;
  readonly ledgerType = LedgerType.FABRIC;

  private _connected = false;
  private readonly orgMSP: string;
  private readonly state: FabricWorldState;
  private readonly eventHandlers = new Set<EventHandler>();

  constructor(options: FabricConnectorOptions) {
    this.ledgerId = options.ledgerId;
    this.orgMSP = options.organizationMSP ?? 'Org1MSP';
    this.state = new FabricWorldState();
    if (options.initialAssets) {
      this.state.seedAssets(options.initialAssets, this.orgMSP);
    }
  }

  async connect(): Promise<void> {
    this._connected = true;
    logger.info({ ledgerId: this.ledgerId, orgMSP: this.orgMSP }, 'Fabric connector connected');
    this.emit({ type: 'connector:connected', data: { ledgerId: this.ledgerId } });
  }

  async disconnect(): Promise<void> {
    this._connected = false;
    logger.info({ ledgerId: this.ledgerId }, 'Fabric connector disconnected');
  }

  isConnected(): boolean {
    return this._connected;
  }

  async getAsset(assetId: string): Promise<Asset | null> {
    this.assertConnected();
    const record = this.state.getAsset(assetId);
    if (!record) return null;
    return this.recordToAsset(record);
  }

  async lockAsset(params: LockAssetParams): Promise<LockReceipt> {
    this.assertConnected();

    const record = this.state.getAsset(params.assetId);
    if (!record) throw new AssetNotFoundError(params.assetId, this.ledgerId);
    if (record.locked) throw new AssetLockedError(params.assetId, record.lockedByTransfer ?? 'unknown');
    if (record.state !== 'ACTIVE') {
      throw new ConnectorError(
        `Asset '${params.assetId}' is in state '${record.state}' and cannot be locked`,
        this.ledgerId,
      );
    }

    const txId = uuidv4();
    const block = this.state.commitTransaction(txId);

    this.state.putAsset({
      ...record,
      locked: true,
      lockedByTransfer: params.transferId,
      state: 'LOCKED',
      txHistory: [...record.txHistory, txId],
    });

    logger.info({ assetId: params.assetId, txId, transferId: params.transferId }, 'Fabric asset locked');

    this.emit({
      type: 'asset:locked',
      data: { assetId: params.assetId, txId, transferId: params.transferId, blockNumber: block.number },
    });

    return {
      txId,
      assetId: params.assetId,
      lockedAmount: record.amount,
      timestamp: block.timestamp,
    };
  }

  async unlockAsset(params: UnlockAssetParams): Promise<void> {
    this.assertConnected();

    const record = this.state.getAsset(params.assetId);
    if (!record) throw new AssetNotFoundError(params.assetId, this.ledgerId);

    const txId = uuidv4();
    this.state.commitTransaction(txId);

    this.state.putAsset({
      ...record,
      locked: false,
      lockedByTransfer: null,
      state: 'ACTIVE',
      txHistory: [...record.txHistory, txId],
    });

    logger.info({ assetId: params.assetId, transferId: params.transferId }, 'Fabric asset unlocked');
    this.emit({ type: 'asset:unlocked', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async mintRepresentation(params: MintParams): Promise<MintReceipt> {
    this.assertConnected();

    const mintedId = `bridged-${params.originalAssetId}-${uuidv4().slice(0, 8)}`;
    const txId = uuidv4();
    const block = this.state.commitTransaction(txId);

    const newRecord: FabricAssetRecord = {
      id: mintedId,
      type: params.assetType,
      owner: params.recipient,
      amount: params.amount,
      metadata: {
        transferId: params.transferId,
        proofId: params.proofId,
        originalAssetId: params.originalAssetId,
        bridged: true,
      },
      locked: false,
      lockedByTransfer: null,
      state: 'BRIDGED',
      organizationMSP: this.orgMSP,
      docType: 'bridged-asset',
      txHistory: [txId],
    };

    this.state.putAsset(newRecord);

    logger.info({ mintedId, txId, transferId: params.transferId }, 'Fabric bridged asset created');
    this.emit({
      type: 'asset:minted',
      data: { mintedAssetId: mintedId, txId, transferId: params.transferId, blockNumber: block.number },
    });

    return { txId, mintedAssetId: mintedId, timestamp: block.timestamp };
  }

  async burnRepresentation(params: BurnParams): Promise<void> {
    this.assertConnected();

    const record = this.state.getAsset(params.assetId);
    if (!record) throw new AssetNotFoundError(params.assetId, this.ledgerId);

    const txId = uuidv4();
    this.state.commitTransaction(txId);
    this.state.deleteAsset(params.assetId);

    logger.info({ assetId: params.assetId, transferId: params.transferId }, 'Fabric asset burned');
    this.emit({ type: 'asset:burned', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async getTransactionProof(txId: string): Promise<TransactionProof> {
    this.assertConnected();

    let block = this.state.getBlock(txId);
    if (!block) {
      block = this.state.commitTransaction(txId);
    }

    return {
      id: uuidv4(),
      txId,
      ledgerId: this.ledgerId,
      blockHash: block.dataHash,
      blockNumber: block.number,
      timestamp: block.timestamp,
      payload: {
        txId,
        channelId: this.ledgerId,
        orgMSP: this.orgMSP,
        previousHash: block.previousHash,
      },
      signature: `fabric-sig-${uuidv4()}`,
    };
  }

  listenToEvents(handler: EventHandler): void {
    this.eventHandlers.add(handler);
  }

  removeEventListener(handler: EventHandler): void {
    this.eventHandlers.delete(handler);
  }

  getStatus(): ConnectorStatus {
    return {
      ledgerId: this.ledgerId,
      ledgerType: this.ledgerType,
      connected: this._connected,
      blockHeight: this.state.getBlockHeight(),
      lastChecked: new Date().toISOString(),
      assetCount: this.state.getAllAssets().length,
    };
  }

  private recordToAsset(record: FabricAssetRecord): Asset {
    return {
      id: record.id,
      type: record.type,
      owner: record.owner,
      amount: record.amount,
      metadata: record.metadata,
      locked: record.locked,
      lockedByTransfer: record.lockedByTransfer,
    };
  }

  private emit(partial: { type: string; data: Record<string, unknown> }): void {
    const event: LedgerEvent = {
      type: partial.type,
      ledgerId: this.ledgerId,
      txId: uuidv4(),
      timestamp: new Date().toISOString(),
      data: partial.data,
    };
    for (const handler of this.eventHandlers) {
      Promise.resolve(handler(event)).catch((err) => {
        logger.error({ err, eventType: event.type }, 'Event handler error');
      });
    }
  }

  private assertConnected(): void {
    if (!this._connected) {
      throw new ConnectorError('Connector is not connected', this.ledgerId);
    }
  }
}
