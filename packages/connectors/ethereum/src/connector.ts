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
  InsufficientBalanceError,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';
import { EthLedgerState } from './ledger-state';

const logger = createLogger('connector:ethereum');

export interface EthereumConnectorOptions {
  ledgerId: string;
  initialBalances?: Record<string, Record<string, string>>;
}

export class EthereumConnector implements ILedgerConnector {
  readonly ledgerId: string;
  readonly ledgerType = LedgerType.ETHEREUM;

  private _connected = false;
  private readonly state: EthLedgerState;
  private readonly eventHandlers = new Set<EventHandler>();
  private readonly lockTxIndex = new Map<string, string>();

  constructor(options: EthereumConnectorOptions) {
    this.ledgerId = options.ledgerId;
    this.state = new EthLedgerState();
    if (options.initialBalances) {
      this.state.seedBalances(options.initialBalances);
    }
  }

  async connect(): Promise<void> {
    this._connected = true;
    logger.info({ ledgerId: this.ledgerId }, 'Ethereum connector connected');
    this.emit({ type: 'connector:connected', data: { ledgerId: this.ledgerId } });
  }

  async disconnect(): Promise<void> {
    this._connected = false;
    logger.info({ ledgerId: this.ledgerId }, 'Ethereum connector disconnected');
  }

  isConnected(): boolean {
    return this._connected;
  }

  async getAsset(assetId: string): Promise<Asset | null> {
    this.assertConnected();
    return this.state.getAsset(assetId);
  }

  async lockAsset(params: LockAssetParams): Promise<LockReceipt> {
    this.assertConnected();

    const asset = this.state.getAsset(params.assetId);
    if (!asset) {
      throw new AssetNotFoundError(params.assetId, this.ledgerId);
    }
    if (asset.locked) {
      throw new AssetLockedError(params.assetId, asset.lockedByTransfer ?? 'unknown');
    }

    const requestedAmount = BigInt(Math.floor(parseFloat(params.amount)));
    const [owner, token] = params.assetId.split(':');

    if (owner && token) {
      const balance = this.state.getBalance(owner, token);
      if (balance < requestedAmount) {
        throw new InsufficientBalanceError(params.assetId, params.amount, balance.toString());
      }
      this.state.debitBalance(owner, token, requestedAmount);
    }

    const txId = uuidv4();
    const block = this.state.mineBlock(txId);

    const locked: Asset = {
      ...asset,
      amount: params.amount,
      locked: true,
      lockedByTransfer: params.transferId,
    };
    this.state.setAsset(locked);
    this.lockTxIndex.set(params.transferId, txId);

    logger.info({ assetId: params.assetId, txId, transferId: params.transferId }, 'Asset locked');

    this.emit({
      type: 'asset:locked',
      data: { assetId: params.assetId, txId, transferId: params.transferId, blockNumber: block.number },
    });

    return {
      txId,
      assetId: params.assetId,
      lockedAmount: params.amount,
      timestamp: block.timestamp,
    };
  }

  async unlockAsset(params: UnlockAssetParams): Promise<void> {
    this.assertConnected();

    const asset = this.state.getAsset(params.assetId);
    if (!asset) {
      throw new AssetNotFoundError(params.assetId, this.ledgerId);
    }

    const [owner, token] = params.assetId.split(':');
    if (owner && token && asset.locked) {
      const amount = BigInt(Math.floor(parseFloat(asset.amount)));
      this.state.creditBalance(owner, token, amount);
    }

    const unlocked: Asset = { ...asset, locked: false, lockedByTransfer: null };
    this.state.setAsset(unlocked);
    this.lockTxIndex.delete(params.transferId);

    const txId = uuidv4();
    this.state.mineBlock(txId);

    logger.info({ assetId: params.assetId, transferId: params.transferId }, 'Asset unlocked');
    this.emit({ type: 'asset:unlocked', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async mintRepresentation(params: MintParams): Promise<MintReceipt> {
    this.assertConnected();

    const mintedAssetId = `${params.recipient}:${params.assetType}`;
    const txId = uuidv4();
    const block = this.state.mineBlock(txId);

    const amount = BigInt(Math.floor(parseFloat(params.amount)));
    this.state.creditBalance(params.recipient, params.assetType, amount);

    const existing = this.state.getAsset(mintedAssetId);
    const currentAmount = existing ? BigInt(Math.floor(parseFloat(existing.amount))) : 0n;

    this.state.setAsset({
      id: mintedAssetId,
      type: params.assetType,
      owner: params.recipient,
      amount: (currentAmount + amount).toString(),
      metadata: { transferId: params.transferId, proofId: params.proofId, bridged: true },
      locked: false,
      lockedByTransfer: null,
    });

    logger.info({ mintedAssetId, txId, transferId: params.transferId }, 'Asset representation minted');
    this.emit({
      type: 'asset:minted',
      data: { mintedAssetId, txId, transferId: params.transferId, blockNumber: block.number },
    });

    return { txId, mintedAssetId, timestamp: block.timestamp };
  }

  async burnRepresentation(params: BurnParams): Promise<void> {
    this.assertConnected();

    const asset = this.state.getAsset(params.assetId);
    if (!asset) {
      throw new AssetNotFoundError(params.assetId, this.ledgerId);
    }

    const [owner, token] = params.assetId.split(':');
    if (owner && token) {
      const amount = BigInt(Math.floor(parseFloat(asset.amount)));
      this.state.debitBalance(owner, token, amount);
    }

    this.state.deleteAsset(params.assetId);
    const txId = uuidv4();
    this.state.mineBlock(txId);

    logger.info({ assetId: params.assetId, transferId: params.transferId }, 'Asset representation burned');
    this.emit({ type: 'asset:burned', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async getTransactionProof(txId: string): Promise<TransactionProof> {
    this.assertConnected();

    const block = this.state.getBlock(txId);

    if (!block) {
      const syntheticBlock = this.state.mineBlock(txId);
      return this.buildProof(txId, syntheticBlock.hash, syntheticBlock.number, syntheticBlock.timestamp);
    }

    return this.buildProof(txId, block.hash, block.number, block.timestamp);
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
      blockHeight: this.state.getCurrentBlockHeight(),
      lastChecked: new Date().toISOString(),
      assetCount: this.state.getAllAssets().length,
    };
  }

  private buildProof(
    txId: string,
    blockHash: string,
    blockNumber: number,
    timestamp: string,
  ): TransactionProof {
    return {
      id: uuidv4(),
      txId,
      ledgerId: this.ledgerId,
      blockHash,
      blockNumber,
      timestamp,
      payload: { txId, ledger: this.ledgerId },
      signature: `eth-sig-${uuidv4()}`,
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
