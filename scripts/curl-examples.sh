#!/usr/bin/env bash
set -euo pipefail

BASE="http://localhost:3000/api/v1"

echo "=== Create ETH → Fabric transfer ==="
TRANSFER=$(curl -sf -X POST "$BASE/transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceLedger": "ethereum-mainnet",
    "targetLedger": "fabric-network-1",
    "assetId": "0xAlice:ETH",
    "assetType": "ETH",
    "amount": "100",
    "requester": "0xAlice"
  }')
echo "$TRANSFER" | jq .
TRANSFER_ID=$(echo "$TRANSFER" | jq -r '.data.id')
echo "Transfer ID: $TRANSFER_ID"

echo ""
echo "=== Process transfer manually ==="
curl -sf -X POST "$BASE/transfers/$TRANSFER_ID/process" | jq .

echo ""
echo "=== Get transfer by ID ==="
curl -sf "$BASE/transfers/$TRANSFER_ID" | jq .

echo ""
echo "=== Get audit trail ==="
curl -sf "$BASE/transfers/$TRANSFER_ID/audit" | jq .

echo ""
echo "=== List all transfers ==="
curl -sf "$BASE/transfers" | jq .

echo ""
echo "=== List COMPLETED transfers ==="
curl -sf "$BASE/transfers?status=COMPLETED" | jq .

echo ""
echo "=== List connectors ==="
curl -sf "$BASE/connectors" | jq .

echo ""
echo "=== Inspect asset on Ethereum ==="
curl -sf "$BASE/connectors/ethereum-mainnet/asset/0xAlice:ETH" | jq .

echo ""
echo "=== Health check ==="
curl -sf "$BASE/health" | jq .

echo ""
echo "=== Metrics (Prometheus) ==="
curl -sf "$BASE/metrics"

echo ""
echo "=== Metrics (JSON) ==="
curl -sf "$BASE/metrics/json" | jq .

echo ""
echo "=== Create transfer that will FAIL (bad assetId) ==="
FAILED=$(curl -sf -X POST "$BASE/transfers" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceLedger": "ethereum-mainnet",
    "targetLedger": "fabric-network-1",
    "assetId": "0xAlice:NONEXISTENT",
    "assetType": "NONEXISTENT",
    "amount": "100",
    "requester": "0xAlice"
  }')
FAILED_ID=$(echo "$FAILED" | jq -r '.data.id')
echo "Failed transfer ID: $FAILED_ID"

curl -sf -X POST "$BASE/transfers/$FAILED_ID/process" | jq '.data.status'

echo ""
echo "=== Rollback the failed transfer ==="
curl -sf -X POST "$BASE/transfers/$FAILED_ID/rollback" | jq '.data.status'

echo ""
echo "Done."
