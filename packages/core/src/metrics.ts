import { TransferStatus } from '@cacti-bridge/types';

interface Counter {
  value: number;
  increment(): void;
  get(): number;
}

interface Gauge {
  value: number;
  set(v: number): void;
  get(): number;
}

function makeCounter(): Counter {
  return {
    value: 0,
    increment() { this.value++; },
    get() { return this.value; },
  };
}

function makeGauge(): Gauge {
  return {
    value: 0,
    set(v: number) { this.value = v; },
    get() { return this.value; },
  };
}

export const metrics = {
  transfersInitiated: makeCounter(),
  transfersCompleted: makeCounter(),
  transfersFailed: makeCounter(),
  transfersRolledBack: makeCounter(),
  transfersRetried: makeCounter(),
  activeTransfers: makeGauge(),

  transfersByStatus: Object.fromEntries(
    Object.values(TransferStatus).map((s) => [s, makeGauge()]),
  ) as Record<TransferStatus, Gauge>,

  connectorErrors: makeCounter(),
  verifierFailures: makeCounter(),
  policyRejections: makeCounter(),

  toPrometheusText(): string {
    const lines: string[] = [];

    const append = (name: string, value: number, labels?: Record<string, string>) => {
      const labelStr = labels
        ? '{' + Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(',') + '}'
        : '';
      lines.push(`cacti_bridge_${name}${labelStr} ${value}`);
    };

    append('transfers_initiated_total', this.transfersInitiated.get());
    append('transfers_completed_total', this.transfersCompleted.get());
    append('transfers_failed_total', this.transfersFailed.get());
    append('transfers_rolled_back_total', this.transfersRolledBack.get());
    append('transfers_retried_total', this.transfersRetried.get());
    append('transfers_active', this.activeTransfers.get());
    append('connector_errors_total', this.connectorErrors.get());
    append('verifier_failures_total', this.verifierFailures.get());
    append('policy_rejections_total', this.policyRejections.get());

    for (const [status, gauge] of Object.entries(this.transfersByStatus)) {
      append('transfers_by_status', gauge.get(), { status });
    }

    return lines.join('\n') + '\n';
  },
};
