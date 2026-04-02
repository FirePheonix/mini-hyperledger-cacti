import { TransferStatus, InvalidTransferStateError } from '@cacti-bridge/types';

type Transition = {
  from: TransferStatus | TransferStatus[];
  to: TransferStatus;
};

const TRANSITIONS: Transition[] = [
  { from: TransferStatus.REQUESTED, to: TransferStatus.POLICY_APPROVED },
  { from: TransferStatus.REQUESTED, to: TransferStatus.FAILED },
  { from: TransferStatus.POLICY_APPROVED, to: TransferStatus.SOURCE_LOCKED },
  { from: TransferStatus.POLICY_APPROVED, to: TransferStatus.FAILED },
  { from: TransferStatus.SOURCE_LOCKED, to: TransferStatus.PROOF_GENERATED },
  { from: TransferStatus.SOURCE_LOCKED, to: TransferStatus.FAILED },
  { from: TransferStatus.PROOF_GENERATED, to: TransferStatus.VERIFIED },
  { from: TransferStatus.PROOF_GENERATED, to: TransferStatus.FAILED },
  { from: TransferStatus.VERIFIED, to: TransferStatus.TARGET_MINTED },
  { from: TransferStatus.VERIFIED, to: TransferStatus.FAILED },
  { from: TransferStatus.TARGET_MINTED, to: TransferStatus.COMPLETED },
  { from: TransferStatus.TARGET_MINTED, to: TransferStatus.FAILED },
  { from: TransferStatus.FAILED, to: TransferStatus.REQUESTED },
  { from: TransferStatus.FAILED, to: TransferStatus.ROLLBACK_PENDING },
  { from: TransferStatus.ROLLBACK_PENDING, to: TransferStatus.ROLLED_BACK },
  { from: TransferStatus.ROLLBACK_PENDING, to: TransferStatus.FAILED },
];

const allowedTransitions = new Map<TransferStatus, Set<TransferStatus>>();

for (const { from, to } of TRANSITIONS) {
  const sources = Array.isArray(from) ? from : [from];
  for (const source of sources) {
    if (!allowedTransitions.has(source)) {
      allowedTransitions.set(source, new Set());
    }
    allowedTransitions.get(source)!.add(to);
  }
}

export function canTransition(from: TransferStatus, to: TransferStatus): boolean {
  return allowedTransitions.get(from)?.has(to) ?? false;
}

export function assertTransition(
  transferId: string,
  from: TransferStatus,
  to: TransferStatus,
): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransferStateError(transferId, from, to);
  }
}

export function getAllowedTransitions(from: TransferStatus): TransferStatus[] {
  return [...(allowedTransitions.get(from) ?? [])];
}
