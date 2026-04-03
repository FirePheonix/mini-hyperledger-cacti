import { Asset } from '@cacti-bridge/types';

export type AssetState = 'ACTIVE' | 'LOCKED' | 'BURNED' | 'BRIDGED';

export interface FabricAssetRecord extends Asset {
  state: AssetState;
  organizationMSP: string;
  docType: string;
  txHistory: string[];
}

export interface FabricBlock {
  number: number;
  dataHash: string;
  previousHash: string;
  timestamp: string;
  transactions: string[];
}

export class FabricWorldState {
  private ledger = new Map<string, FabricAssetRecord>();
  private blocks: FabricBlock[] = [];
  private txToBlock = new Map<string, number>();
  private blockHeight = 0;

  putAsset(record: FabricAssetRecord): void {
    this.ledger.set(record.id, { ...record });
  }

  getAsset(assetId: string): FabricAssetRecord | null {
    return this.ledger.get(assetId) ?? null;
  }

  deleteAsset(assetId: string): void {
    this.ledger.delete(assetId);
  }

  getAllAssets(): FabricAssetRecord[] {
    return [...this.ledger.values()];
  }

  seedAssets(
    initial: Array<{ id: string; type: string; owner: string; value: string }>,
    orgMSP = 'Org1MSP',
  ): void {
    for (const a of initial) {
      this.putAsset({
        id: a.id,
        type: a.type,
        owner: a.owner,
        amount: a.value,
        metadata: { value: a.value, org: orgMSP },
        locked: false,
        lockedByTransfer: null,
        state: 'ACTIVE',
        organizationMSP: orgMSP,
        docType: 'asset',
        txHistory: [],
      });
    }
  }

  commitTransaction(txId: string): FabricBlock {
    this.blockHeight++;
    const prev = this.blocks[this.blockHeight - 2];
    const block: FabricBlock = {
      number: this.blockHeight,
      dataHash: Buffer.from(`data-${this.blockHeight}-${txId}`).toString('hex').slice(0, 64),
      previousHash: prev?.dataHash ?? '0'.repeat(64),
      timestamp: new Date().toISOString(),
      transactions: [txId],
    };
    this.blocks.push(block);
    this.txToBlock.set(txId, block.number);
    return block;
  }

  getBlock(txId: string): FabricBlock | null {
    const num = this.txToBlock.get(txId);
    if (num === undefined) return null;
    return this.blocks[num - 1] ?? null;
  }

  getBlockHeight(): number {
    return this.blockHeight;
  }
}
