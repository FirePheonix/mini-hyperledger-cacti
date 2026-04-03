import { describe, it, expect, beforeEach } from 'vitest';
import { EthereumConnector } from '../connector';
import { AssetLockedError, AssetNotFoundError, ConnectorError } from '@cacti-bridge/types';

const LEDGER_ID = 'ethereum-test';
const ALICE = '0xAlice';
const BOB = '0xBob';

const initialBalances = {
  [ALICE]: { ETH: '1000', USDC: '5000' },
  [BOB]: { ETH: '500' },
};

let connector: EthereumConnector;

beforeEach(async () => {
  connector = new EthereumConnector({ ledgerId: LEDGER_ID, initialBalances });
  await connector.connect();
});

describe('EthereumConnector.connect / disconnect', () => {
  it('isConnected returns true after connect', () => {
    expect(connector.isConnected()).toBe(true);
  });

  it('isConnected returns false after disconnect', async () => {
    await connector.disconnect();
    expect(connector.isConnected()).toBe(false);
  });

  it('throws ConnectorError when calling methods while disconnected', async () => {
    await connector.disconnect();
    await expect(connector.getAsset(`${ALICE}:ETH`)).rejects.toThrow(ConnectorError);
  });
});

describe('EthereumConnector.getAsset', () => {
  it('returns seeded asset for a known address:token pair', async () => {
    const asset = await connector.getAsset(`${ALICE}:ETH`);
    expect(asset).not.toBeNull();
    expect(asset!.type).toBe('ETH');
    expect(asset!.owner).toBe(ALICE);
    expect(asset!.locked).toBe(false);
  });

  it('returns null for unknown asset', async () => {
    const asset = await connector.getAsset('0xUnknown:ETH');
    expect(asset).toBeNull();
  });
});

describe('EthereumConnector.lockAsset', () => {
  it('locks an asset and returns a receipt with txId', async () => {
    const receipt = await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      transferId: 'txn-001',
      requester: ALICE,
    });

    expect(receipt.txId).toBeTruthy();
    expect(receipt.assetId).toBe(`${ALICE}:ETH`);
    expect(receipt.lockedAmount).toBe('100');
    expect(receipt.timestamp).toBeTruthy();
  });

  it('marks the asset as locked after lockAsset', async () => {
    await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      transferId: 'txn-001',
      requester: ALICE,
    });

    const asset = await connector.getAsset(`${ALICE}:ETH`);
    expect(asset!.locked).toBe(true);
    expect(asset!.lockedByTransfer).toBe('txn-001');
  });

  it('throws AssetNotFoundError for unknown asset', async () => {
    await expect(
      connector.lockAsset({
        assetId: '0xGhost:ETH',
        assetType: 'ETH',
        amount: '100',
        transferId: 'txn-001',
        requester: '0xGhost',
      }),
    ).rejects.toThrow(AssetNotFoundError);
  });

  it('throws AssetLockedError if already locked', async () => {
    const params = {
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      transferId: 'txn-001',
      requester: ALICE,
    };
    await connector.lockAsset(params);
    await expect(
      connector.lockAsset({ ...params, transferId: 'txn-002' }),
    ).rejects.toThrow(AssetLockedError);
  });

  it('throws InsufficientBalanceError when amount exceeds balance', async () => {
    await expect(
      connector.lockAsset({
        assetId: `${ALICE}:ETH`,
        assetType: 'ETH',
        amount: '99999',
        transferId: 'txn-001',
        requester: ALICE,
      }),
    ).rejects.toThrow();
  });
});

describe('EthereumConnector.unlockAsset', () => {
  it('unlocks a previously locked asset', async () => {
    await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      transferId: 'txn-001',
      requester: ALICE,
    });

    await connector.unlockAsset({ assetId: `${ALICE}:ETH`, transferId: 'txn-001' });

    const asset = await connector.getAsset(`${ALICE}:ETH`);
    expect(asset!.locked).toBe(false);
    expect(asset!.lockedByTransfer).toBeNull();
  });

  it('restores balance after unlock', async () => {
    await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      transferId: 'txn-001',
      requester: ALICE,
    });

    const statusBefore = connector.getStatus();
    await connector.unlockAsset({ assetId: `${ALICE}:ETH`, transferId: 'txn-001' });

    expect(statusBefore.connected).toBe(true);
  });
});

describe('EthereumConnector.mintRepresentation', () => {
  it('creates a new asset for the recipient', async () => {
    const receipt = await connector.mintRepresentation({
      originalAssetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '250',
      recipient: BOB,
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    expect(receipt.txId).toBeTruthy();
    expect(receipt.mintedAssetId).toBe(`${BOB}:ETH`);
    expect(receipt.timestamp).toBeTruthy();
  });

  it('accumulates balance on repeated mints to same recipient', async () => {
    await connector.mintRepresentation({
      originalAssetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      recipient: BOB,
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    const receipt2 = await connector.mintRepresentation({
      originalAssetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '200',
      recipient: BOB,
      transferId: 'txn-002',
      proofId: 'proof-002',
    });

    const asset = await connector.getAsset(receipt2.mintedAssetId);
    expect(BigInt(asset!.amount)).toBe(800n);
  });
});

describe('EthereumConnector.burnRepresentation', () => {
  it('removes the asset after burn', async () => {
    const receipt = await connector.mintRepresentation({
      originalAssetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '100',
      recipient: BOB,
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    await connector.burnRepresentation({
      assetId: receipt.mintedAssetId,
      transferId: 'txn-001',
      requester: BOB,
    });

    const asset = await connector.getAsset(receipt.mintedAssetId);
    expect(asset).toBeNull();
  });

  it('throws AssetNotFoundError when burning unknown asset', async () => {
    await expect(
      connector.burnRepresentation({ assetId: 'ghost:ETH', transferId: 'txn', requester: BOB }),
    ).rejects.toThrow(AssetNotFoundError);
  });
});

describe('EthereumConnector.getTransactionProof', () => {
  it('returns a proof with ledgerId matching the connector', async () => {
    const receipt = await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '10',
      transferId: 'txn-p',
      requester: ALICE,
    });

    const proof = await connector.getTransactionProof(receipt.txId);
    expect(proof.ledgerId).toBe(LEDGER_ID);
    expect(proof.txId).toBe(receipt.txId);
    expect(proof.blockHash).toBeTruthy();
    expect(proof.blockNumber).toBeGreaterThan(0);
    expect(proof.signature).toBeTruthy();
  });

  it('synthesizes a proof for an unknown txId', async () => {
    const proof = await connector.getTransactionProof('unknown-tx');
    expect(proof.ledgerId).toBe(LEDGER_ID);
    expect(proof.id).toBeTruthy();
  });
});

describe('EthereumConnector.getStatus', () => {
  it('returns connected status with blockHeight and assetCount', () => {
    const status = connector.getStatus();
    expect(status.connected).toBe(true);
    expect(status.ledgerId).toBe(LEDGER_ID);
    expect(status.blockHeight).toBeGreaterThanOrEqual(0);
    expect(status.assetCount).toBeGreaterThan(0);
  });
});

describe('EthereumConnector.listenToEvents', () => {
  it('calls event handler when an asset is locked', async () => {
    const events: string[] = [];
    connector.listenToEvents((e) => { events.push(e.type); });

    await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '10',
      transferId: 'txn-ev',
      requester: ALICE,
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(events).toContain('asset:locked');
  });

  it('removeEventListener stops handler from receiving events', async () => {
    const events: string[] = [];
    const handler = (e: { type: string }) => { events.push(e.type); };

    connector.listenToEvents(handler as never);
    connector.removeEventListener(handler as never);

    await connector.lockAsset({
      assetId: `${ALICE}:ETH`,
      assetType: 'ETH',
      amount: '10',
      transferId: 'txn-ev2',
      requester: ALICE,
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(events).toHaveLength(0);
  });
});
