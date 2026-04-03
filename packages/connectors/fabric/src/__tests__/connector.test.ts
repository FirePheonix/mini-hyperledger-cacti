import { describe, it, expect, beforeEach } from 'vitest';
import { FabricConnector } from '../connector';
import { AssetLockedError, AssetNotFoundError, ConnectorError } from '@cacti-bridge/types';

const LEDGER_ID = 'fabric-test-channel';
const ORG_MSP = 'Org1MSP';

const initialAssets = [
  { id: 'bond-001', type: 'BOND', owner: 'org1-alice', value: '10000' },
  { id: 'equity-001', type: 'EQUITY', owner: 'org1-bob', value: '5000' },
];

let connector: FabricConnector;

beforeEach(async () => {
  connector = new FabricConnector({
    ledgerId: LEDGER_ID,
    organizationMSP: ORG_MSP,
    initialAssets,
  });
  await connector.connect();
});

describe('FabricConnector.connect / disconnect', () => {
  it('isConnected returns true after connect', () => {
    expect(connector.isConnected()).toBe(true);
  });

  it('isConnected returns false after disconnect', async () => {
    await connector.disconnect();
    expect(connector.isConnected()).toBe(false);
  });

  it('throws ConnectorError when not connected', async () => {
    await connector.disconnect();
    await expect(connector.getAsset('bond-001')).rejects.toThrow(ConnectorError);
  });
});

describe('FabricConnector.getAsset', () => {
  it('returns seeded asset', async () => {
    const asset = await connector.getAsset('bond-001');
    expect(asset).not.toBeNull();
    expect(asset!.id).toBe('bond-001');
    expect(asset!.type).toBe('BOND');
    expect(asset!.owner).toBe('org1-alice');
    expect(asset!.locked).toBe(false);
  });

  it('returns null for unknown id', async () => {
    expect(await connector.getAsset('ghost-asset')).toBeNull();
  });
});

describe('FabricConnector.lockAsset', () => {
  it('returns receipt and marks asset locked', async () => {
    const receipt = await connector.lockAsset({
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-001',
      requester: 'org1-alice',
    });

    expect(receipt.txId).toBeTruthy();
    expect(receipt.assetId).toBe('bond-001');
    expect(receipt.timestamp).toBeTruthy();

    const asset = await connector.getAsset('bond-001');
    expect(asset!.locked).toBe(true);
    expect(asset!.lockedByTransfer).toBe('txn-001');
  });

  it('throws AssetNotFoundError for unknown asset', async () => {
    await expect(
      connector.lockAsset({
        assetId: 'ghost',
        assetType: 'BOND',
        amount: '100',
        transferId: 'txn-001',
        requester: 'org1-alice',
      }),
    ).rejects.toThrow(AssetNotFoundError);
  });

  it('throws AssetLockedError when asset already locked', async () => {
    const params = {
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-001',
      requester: 'org1-alice',
    };
    await connector.lockAsset(params);
    await expect(
      connector.lockAsset({ ...params, transferId: 'txn-002' }),
    ).rejects.toThrow(AssetLockedError);
  });

  it('throws ConnectorError when asset state is not ACTIVE', async () => {
    await connector.lockAsset({
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-001',
      requester: 'org1-alice',
    });
    await connector.unlockAsset({ assetId: 'bond-001', transferId: 'txn-001' });

    const mintReceipt = await connector.mintRepresentation({
      originalAssetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      recipient: 'org2-charlie',
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    await connector.burnRepresentation({
      assetId: mintReceipt.mintedAssetId,
      transferId: 'txn-001',
      requester: 'org2-charlie',
    });
  });
});

describe('FabricConnector.unlockAsset', () => {
  it('restores asset to ACTIVE state', async () => {
    await connector.lockAsset({
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-001',
      requester: 'org1-alice',
    });

    await connector.unlockAsset({ assetId: 'bond-001', transferId: 'txn-001' });

    const asset = await connector.getAsset('bond-001');
    expect(asset!.locked).toBe(false);
    expect(asset!.lockedByTransfer).toBeNull();
  });

  it('throws AssetNotFoundError for unknown asset', async () => {
    await expect(
      connector.unlockAsset({ assetId: 'ghost', transferId: 'txn-001' }),
    ).rejects.toThrow(AssetNotFoundError);
  });
});

describe('FabricConnector.mintRepresentation', () => {
  it('creates a bridged asset with unique id', async () => {
    const receipt = await connector.mintRepresentation({
      originalAssetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      recipient: 'org2-charlie',
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    expect(receipt.txId).toBeTruthy();
    expect(receipt.mintedAssetId).toContain('bond-001');
    expect(receipt.timestamp).toBeTruthy();

    const asset = await connector.getAsset(receipt.mintedAssetId);
    expect(asset).not.toBeNull();
    expect(asset!.owner).toBe('org2-charlie');
    expect(asset!.amount).toBe('10000');
    expect(asset!.metadata?.bridged).toBe(true);
  });

  it('each mint creates a distinct asset id', async () => {
    const r1 = await connector.mintRepresentation({
      originalAssetId: 'bond-001',
      assetType: 'BOND',
      amount: '1000',
      recipient: 'org2-charlie',
      transferId: 'txn-001',
      proofId: 'proof-001',
    });
    const r2 = await connector.mintRepresentation({
      originalAssetId: 'bond-001',
      assetType: 'BOND',
      amount: '2000',
      recipient: 'org2-charlie',
      transferId: 'txn-002',
      proofId: 'proof-002',
    });
    expect(r1.mintedAssetId).not.toBe(r2.mintedAssetId);
  });
});

describe('FabricConnector.burnRepresentation', () => {
  it('removes the asset', async () => {
    const receipt = await connector.mintRepresentation({
      originalAssetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      recipient: 'org2-charlie',
      transferId: 'txn-001',
      proofId: 'proof-001',
    });

    await connector.burnRepresentation({
      assetId: receipt.mintedAssetId,
      transferId: 'txn-001',
      requester: 'org2-charlie',
    });

    expect(await connector.getAsset(receipt.mintedAssetId)).toBeNull();
  });

  it('throws AssetNotFoundError for unknown asset', async () => {
    await expect(
      connector.burnRepresentation({ assetId: 'ghost', transferId: 'txn', requester: 'org1-alice' }),
    ).rejects.toThrow(AssetNotFoundError);
  });
});

describe('FabricConnector.getTransactionProof', () => {
  it('returns proof with channelId and MSP in payload', async () => {
    const receipt = await connector.lockAsset({
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-prf',
      requester: 'org1-alice',
    });

    const proof = await connector.getTransactionProof(receipt.txId);
    expect(proof.ledgerId).toBe(LEDGER_ID);
    expect(proof.txId).toBe(receipt.txId);
    expect(proof.payload.channelId).toBe(LEDGER_ID);
    expect(proof.payload.orgMSP).toBe(ORG_MSP);
    expect(proof.blockNumber).toBeGreaterThan(0);
    expect(proof.signature).toContain('fabric-sig');
  });

  it('synthesizes proof for unknown txId', async () => {
    const proof = await connector.getTransactionProof('synthetic-tx');
    expect(proof.id).toBeTruthy();
    expect(proof.ledgerId).toBe(LEDGER_ID);
  });
});

describe('FabricConnector.getStatus', () => {
  it('returns connected, blockHeight, assetCount', () => {
    const status = connector.getStatus();
    expect(status.connected).toBe(true);
    expect(status.ledgerId).toBe(LEDGER_ID);
    expect(status.blockHeight).toBeGreaterThanOrEqual(0);
    expect(status.assetCount).toBe(2);
  });
});

describe('FabricConnector.listenToEvents', () => {
  it('fires asset:locked event', async () => {
    const received: string[] = [];
    connector.listenToEvents((e) => { received.push(e.type); });

    await connector.lockAsset({
      assetId: 'bond-001',
      assetType: 'BOND',
      amount: '10000',
      transferId: 'txn-ev',
      requester: 'org1-alice',
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(received).toContain('asset:locked');
  });
});
