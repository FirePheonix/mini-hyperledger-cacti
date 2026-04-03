import { Asset } from '@cacti-bridge/types';

export interface EthAccount {
  address: string;
  balances: Map<string, bigint>;
}

export interface EthBlock {
  number: number;
  hash: string;
  timestamp: string;
  transactions: string[];
}

export class EthLedgerState {
  private accounts = new Map<string, EthAccount>();
  private assets = new Map<string, Asset>();
  private blocks: EthBlock[] = [];
  private txToBlock = new Map<string, number>();
  private blockHeight = 0;

  seedBalances(initial: Record<string, Record<string, string>>): void {
    for (const [address, tokens] of Object.entries(initial)) {
      const balances = new Map<string, bigint>();
      for (const [token, amount] of Object.entries(tokens)) {
        balances.set(token, BigInt(Math.floor(parseFloat(amount))));
      }
      this.accounts.set(address, { address, balances });

      for (const [token, amount] of Object.entries(tokens)) {
        const assetId = `${address}:${token}`;
        this.assets.set(assetId, {
          id: assetId,
          type: token,
          owner: address,
          amount,
          metadata: { address, token },
          locked: false,
          lockedByTransfer: null,
        });
      }
    }
  }

  getAsset(assetId: string): Asset | null {
    return this.assets.get(assetId) ?? null;
  }

  setAsset(asset: Asset): void {
    this.assets.set(asset.id, asset);
  }

  deleteAsset(assetId: string): void {
    this.assets.delete(assetId);
  }

  getBalance(address: string, token: string): bigint {
    return this.accounts.get(address)?.balances.get(token) ?? 0n;
  }

  debitBalance(address: string, token: string, amount: bigint): void {
    const account = this.accounts.get(address);
    if (!account) throw new Error(`Account ${address} not found`);
    const current = account.balances.get(token) ?? 0n;
    if (current < amount) {
      throw new Error(
        `Insufficient ${token} balance for ${address}: have ${current}, need ${amount}`,
      );
    }
    account.balances.set(token, current - amount);
  }

  creditBalance(address: string, token: string, amount: bigint): void {
    let account = this.accounts.get(address);
    if (!account) {
      account = { address, balances: new Map() };
      this.accounts.set(address, account);
    }
    const current = account.balances.get(token) ?? 0n;
    account.balances.set(token, current + amount);
  }

  mineBlock(txId: string): EthBlock {
    this.blockHeight++;
    const block: EthBlock = {
      number: this.blockHeight,
      hash: `0x${Buffer.from(`block-${this.blockHeight}-${txId}`).toString('hex').padEnd(64, '0').slice(0, 64)}`,
      timestamp: new Date().toISOString(),
      transactions: [txId],
    };
    this.blocks.push(block);
    this.txToBlock.set(txId, block.number);
    return block;
  }

  getBlock(txId: string): EthBlock | null {
    const blockNum = this.txToBlock.get(txId);
    if (blockNum === undefined) return null;
    return this.blocks[blockNum - 1] ?? null;
  }

  getCurrentBlockHeight(): number {
    return this.blockHeight;
  }

  getAllAssets(): Asset[] {
    return [...this.assets.values()];
  }
}
