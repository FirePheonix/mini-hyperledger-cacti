import { describe, it, expect } from 'vitest';
import { MockProofVerifier } from '../mock-verifier';
import { TransactionProof, VerificationContext, LedgerType } from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';

const SOURCE_LEDGER = 'ethereum-mainnet';

const validProof = (): TransactionProof => ({
  id: uuidv4(),
  txId: uuidv4(),
  ledgerId: SOURCE_LEDGER,
  blockHash: `0x${uuidv4().replace(/-/g, '')}`,
  blockNumber: 12345678,
  timestamp: new Date().toISOString(),
  payload: { action: 'lock' },
  signature: `sig-${uuidv4()}`,
});

const validCtx = (): VerificationContext => ({
  transferId: uuidv4(),
  sourceLedger: SOURCE_LEDGER,
  targetLedger: 'fabric-network-1',
  assetId: 'asset-001',
  amount: '100',
});

const verifier = new MockProofVerifier();

describe('MockProofVerifier.getSupportedLedgerTypes', () => {
  it('returns ETHEREUM, FABRIC, and MOCK', () => {
    const types = verifier.getSupportedLedgerTypes();
    expect(types).toContain(LedgerType.ETHEREUM);
    expect(types).toContain(LedgerType.FABRIC);
    expect(types).toContain(LedgerType.MOCK);
  });
});

describe('MockProofVerifier.verify — valid proof', () => {
  it('returns valid=true for a well-formed proof', async () => {
    const result = await verifier.verify(validProof(), validCtx());
    expect(result.valid).toBe(true);
    expect(result.verificationId).toBeTruthy();
    expect(result.verifiedAt).toBeTruthy();
    expect(result.reason).toBeUndefined();
  });
});

describe('MockProofVerifier.verify — structural failures', () => {
  it('rejects proof with missing id', async () => {
    const proof = { ...validProof(), id: '' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('missing id');
  });

  it('rejects proof with missing txId', async () => {
    const proof = { ...validProof(), txId: '' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('missing txId');
  });

  it('rejects proof with missing ledgerId', async () => {
    const proof = { ...validProof(), ledgerId: '' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('missing ledgerId');
  });

  it('rejects proof with invalid blockHash', async () => {
    const proof = { ...validProof(), blockHash: 'short' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('blockHash');
  });

  it('rejects proof with negative blockNumber', async () => {
    const proof = { ...validProof(), blockNumber: -1 };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('blockNumber');
  });

  it('rejects proof with missing signature', async () => {
    const proof = { ...validProof(), signature: '' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('missing signature');
  });

  it('rejects proof with invalid timestamp', async () => {
    const proof = { ...validProof(), timestamp: 'not-a-date' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('timestamp');
  });

  it('rejects proof older than 24 hours', async () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const proof = { ...validProof(), timestamp: old };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('too old');
  });

  it('rejects when proof ledgerId does not match context sourceLedger', async () => {
    const proof = { ...validProof(), ledgerId: 'different-chain' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('different-chain');
    expect(result.reason).toContain(SOURCE_LEDGER);
  });
});

describe('MockProofVerifier.verify — multiple issues', () => {
  it('reports all issues separated by semicolons', async () => {
    const proof = { ...validProof(), id: '', txId: '', signature: '' };
    const result = await verifier.verify(proof, validCtx());
    expect(result.valid).toBe(false);
    expect(result.reason).toContain(';');
  });
});
