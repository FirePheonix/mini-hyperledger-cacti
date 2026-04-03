import { getConfig } from '@cacti-bridge/config';
import { createLogger } from '@cacti-bridge/logger';
import { getDatabase } from '@cacti-bridge/persistence';
import { TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { connectorRegistry, TransferOrchestrator } from '@cacti-bridge/core';
import { createPolicyEngineFromConfig } from '@cacti-bridge/policy-engine';
import { MockProofVerifier } from '@cacti-bridge/verifier';
import { EthereumConnector } from '@cacti-bridge/connector-ethereum';
import { FabricConnector } from '@cacti-bridge/connector-fabric';
import { MockLedgerConnector } from '@cacti-bridge/connector-mock';

const logger = createLogger('api-gateway:bootstrap');

export interface AppDeps {
  orchestrator: TransferOrchestrator;
  transferRepo: TransferRepository;
  auditRepo: AuditRepository;
}

export async function bootstrap(): Promise<AppDeps> {
  const config = getConfig();

  const db = getDatabase();
  const transferRepo = new TransferRepository(db);
  const auditRepo = new AuditRepository(db);

  const ethConnector = new EthereumConnector({
    ledgerId: config.ETH_LEDGER_ID,
    initialBalances: config.ETH_INITIAL_BALANCES,
  });

  const fabricConnector = new FabricConnector({
    ledgerId: config.FABRIC_LEDGER_ID,
    initialAssets: config.FABRIC_INITIAL_ASSETS,
  });

  const mockConnector = new MockLedgerConnector({
    ledgerId: config.MOCK_LEDGER_ID,
    failureRate: config.MOCK_FAILURE_RATE,
  });

  connectorRegistry.register(ethConnector);
  connectorRegistry.register(fabricConnector);
  connectorRegistry.register(mockConnector);

  await connectorRegistry.connectAll();

  const policyEngine = createPolicyEngineFromConfig();
  const verifier = new MockProofVerifier();

  const orchestrator = new TransferOrchestrator({
    transferRepo,
    auditRepo,
    connectorRegistry,
    policyEngine,
    verifier,
  });

  logger.info(
    { ledgers: connectorRegistry.getLedgerIds() },
    'Bootstrap complete',
  );

  return { orchestrator, transferRepo, auditRepo };
}
