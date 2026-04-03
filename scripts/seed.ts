import { loadConfig } from '@cacti-bridge/config';
import { createRootLogger, createLogger } from '@cacti-bridge/logger';
import { getDatabase, TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { ConnectorRegistry, TransferOrchestrator } from '@cacti-bridge/core';
import { createPolicyEngineFromConfig } from '@cacti-bridge/policy-engine';
import { MockProofVerifier } from '@cacti-bridge/verifier';
import { EthereumConnector } from '@cacti-bridge/connector-ethereum';
import { FabricConnector } from '@cacti-bridge/connector-fabric';
import { MockLedgerConnector } from '@cacti-bridge/connector-mock';

const config = loadConfig();
createRootLogger();
const logger = createLogger('seed');

async function seed(): Promise<void> {
  logger.info('Starting seed...');

  const db = getDatabase();
  const transferRepo = new TransferRepository(db);
  const auditRepo = new AuditRepository(db);

  const ethConnector = new EthereumConnector({
    ledgerId: config.ETH_LEDGER_ID,
    initialBalances: {
      '0xAlice': { ETH: '1000', USDC: '50000' },
      '0xBob': { ETH: '500', USDC: '25000' },
      '0xCharlie': { ETH: '2000', USDC: '100000' },
    },
  });

  const fabricConnector = new FabricConnector({
    ledgerId: config.FABRIC_LEDGER_ID,
    initialAssets: [
      { id: 'asset-001', type: 'BOND', owner: 'org1-alice', value: '10000' },
      { id: 'asset-002', type: 'EQUITY', owner: 'org1-bob', value: '5000' },
      { id: 'asset-003', type: 'BOND', owner: 'org1-charlie', value: '20000' },
    ],
  });

  const mockConnector = new MockLedgerConnector({ ledgerId: config.MOCK_LEDGER_ID });

  const registry = new ConnectorRegistry();
  registry.register(ethConnector);
  registry.register(fabricConnector);
  registry.register(mockConnector);
  await registry.connectAll();

  const policyEngine = createPolicyEngineFromConfig();
  const verifier = new MockProofVerifier();

  const orchestrator = new TransferOrchestrator({
    transferRepo,
    auditRepo,
    connectorRegistry: registry,
    policyEngine,
    verifier,
  });

  logger.info('Seeding transfers...');

  // 1. Completed ETH → Fabric transfer
  const t1 = await orchestrator.initiateTransfer({
    sourceLedger: config.ETH_LEDGER_ID,
    targetLedger: config.FABRIC_LEDGER_ID,
    assetId: '0xAlice:ETH',
    assetType: 'ETH',
    amount: '100',
    requester: '0xAlice',
    correlationId: 'seed-corr-001',
  });
  await orchestrator.processTransfer(t1.id);
  logger.info({ transferId: t1.id, status: 'COMPLETED' }, 'Seeded ETH→Fabric transfer');

  // 2. Completed Fabric → ETH transfer
  const t2 = await orchestrator.initiateTransfer({
    sourceLedger: config.FABRIC_LEDGER_ID,
    targetLedger: config.ETH_LEDGER_ID,
    assetId: 'asset-002',
    assetType: 'EQUITY',
    amount: '5000',
    requester: 'org1-bob',
    correlationId: 'seed-corr-002',
  });
  await orchestrator.processTransfer(t2.id);
  logger.info({ transferId: t2.id, status: 'COMPLETED' }, 'Seeded Fabric→ETH transfer');

  // 3. Completed ETH → Mock transfer
  const t3 = await orchestrator.initiateTransfer({
    sourceLedger: config.ETH_LEDGER_ID,
    targetLedger: config.MOCK_LEDGER_ID,
    assetId: '0xBob:USDC',
    assetType: 'USDC',
    amount: '1000',
    requester: '0xBob',
    correlationId: 'seed-corr-003',
  });
  await orchestrator.processTransfer(t3.id);
  logger.info({ transferId: t3.id }, 'Seeded ETH→Mock transfer');

  // 4. Failed transfer (asset doesn't exist)
  const t4 = await orchestrator.initiateTransfer({
    sourceLedger: config.ETH_LEDGER_ID,
    targetLedger: config.FABRIC_LEDGER_ID,
    assetId: '0xAlice:NONEXISTENT',
    assetType: 'NONEXISTENT',
    amount: '999',
    requester: '0xAlice',
    correlationId: 'seed-corr-004',
  });
  await orchestrator.processTransfer(t4.id);
  logger.info({ transferId: t4.id, status: 'FAILED' }, 'Seeded failed transfer');

  // 5. Pending transfer (just requested, not yet processed)
  const t5 = await orchestrator.initiateTransfer({
    sourceLedger: config.FABRIC_LEDGER_ID,
    targetLedger: config.MOCK_LEDGER_ID,
    assetId: 'asset-001',
    assetType: 'BOND',
    amount: '10000',
    requester: 'org1-alice',
    correlationId: 'seed-corr-005',
  });
  logger.info({ transferId: t5.id, status: 'REQUESTED' }, 'Seeded pending transfer');

  const list = transferRepo.list();
  logger.info({ total: list.total }, 'Seed complete');

  const byStatus = list.items.reduce(
    (acc, t) => {
      acc[t.status] = (acc[t.status] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  logger.info(byStatus, 'Transfer counts by status');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
