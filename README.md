# Inventory Service

A production-ready, multi-tenant inventory management backend for restaurant chains. Built with **NestJS**, **Prisma**, and **PostgreSQL** with Row-Level Security (RLS) for strict tenant isolation at the data layer.

## Architecture Overview

```
┌─────────────────┐     ┌──────────────┐     ┌──────────────────┐
│   API Gateway   │────▶│  NestJS App  │────▶│   PostgreSQL     │
│  (X-Tenant-ID)  │     │              │     │  + RLS Policies  │
└─────────────────┘     └──────────────┘     └──────────────────┘
                               │
                               ▼
                        ┌──────────────┐
                        │  Pino JSON   │
                        │   Logger     │
                        └──────────────┘
```

### Tenant Isolation Strategy

Tenant isolation is enforced at **two layers**:

1. **Application Layer**: `TenantGuard` validates the `X-Tenant-ID` header and ensures the tenant exists. Future JWT integration would verify user-tenant membership.

2. **Data Layer (RLS)**: PostgreSQL Row-Level Security policies restrict every query to the current tenant context. The `get_current_tenant_and_children()` function allows **parent accounts** to view data across all child locations automatically.

Even if application-layer checks are bypassed or a SQL injection occurs, RLS policies prevent cross-tenant data leakage.

## Tech Stack

- **Runtime**: Node.js + NestJS 10
- **ORM**: Prisma 5 with client extensions
- **Database**: PostgreSQL 16 (ACID transactions for inventory critical operations)
- **Logging**: Pino (structured JSON)
- **API Docs**: Swagger/OpenAPI

> **Why PostgreSQL over MongoDB?** Inventory systems require ACID transactions (to prevent overselling), complex aggregations (parent views across locations), and robust migration tooling. PostgreSQL\'s native RLS provides stronger tenant isolation guarantees than MongoDB\'s client-side filtering. MongoDB can be substituted if horizontal scaling beyond single-node PostgreSQL is required, but the schema and transaction logic would need significant redesign.

## Quick Start

### 1. Infrastructure

```bash
docker-compose up -d postgres redis
```

### 2. Environment

```bash
cp .env.example .env
# Edit DATABASE_URL if needed
```

### 3. Database Setup

```bash
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
```

### 4. Run

```bash
npm install
npm run start:dev
```

API documentation: `http://localhost:3000/api/docs`

## API Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/inventory/items` | Create stock item | X-Tenant-ID |
| PATCH | `/inventory/items/:id` | Update stock item | X-Tenant-ID |
| GET | `/inventory/items` | List stock items | X-Tenant-ID |
| GET | `/inventory/levels` | Current levels (location) | X-Tenant-ID |
| POST | `/inventory/movements` | Record movement | X-Tenant-ID |
| GET | `/inventory/movements` | Query movements | X-Tenant-ID |
| GET | `/inventory/aggregate/levels` | Aggregate across locations | Parent X-Tenant-ID |
| GET | `/inventory/aggregate/movements` | Aggregate movements | Parent X-Tenant-ID |
| GET | `/health` | Health check | Public |

## Database Index Design

### Critical Index: `inventories_tenant_id_item_id_location_id_idx`

```sql
CREATE INDEX "inventories_tenant_id_item_id_location_id_idx"
  ON "inventories"("tenant_id", "item_id", "location_id");
```

**Why this index?**

The `recordMovement` endpoint performs an `upsert` on `Inventory` using the unique composite key `(tenant_id, item_id, location_id)`. In a production restaurant chain with thousands of SKUs across hundreds of locations, the `inventories` table grows rapidly. Without this index, PostgreSQL would perform a sequential scan for every stock movement, causing:

- High latency on the hot path (every sale/restock operation)
- Lock contention during concurrent updates
- CPU saturation on the database

This composite index enables PostgreSQL to use a **Bitmap Index Scan** or **Index Only Scan** for:
- Exact lookups: `tenant_id = ? AND item_id = ? AND location_id = ?`
- Range scans within a tenant: `tenant_id = ? AND item_id = ?`
- Tenant-level summaries: `tenant_id = ?`

Additional indexes included:
- `inventories_tenant_id_quantity_idx` — powers low-stock alert queries
- `stock_movements_tenant_id_created_at_idx` — time-series movement history
- `stock_movements_tenant_id_item_id_location_id_created_at_idx` — item-level audit trails

## Structured Logging

The `POST /inventory/movements` endpoint is instrumented with `StructuredLoggingInterceptor`, emitting JSON logs compatible with ELK, Datadog, or CloudWatch.

### Example Success Log

```json
{
  "level": 30,
  "time": "2024-05-29T10:15:32.847Z",
  "type": "structured_access_log",
  "request_id": "550e8400-e29b-41d4-a716-446655440000",
  "tenant_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "endpoint": "/inventory/movements",
  "http_method": "POST",
  "latency_ms": 45,
  "outcome": "success",
  "status_code": 200,
  "movement_type": "SALE",
  "item_id": "item-456",
  "quantity_requested": 2.5,
  "user_agent": "Mozilla/5.0 (compatible; API-Client/1.0)",
  "client_ip": "192.168.1.100",
  "timestamp": "2024-05-29T10:15:32.847Z"
}
```

### Log Aggregator Integration

Forward these logs to your aggregator using:
- **Filebeat** → Elasticsearch (parse `type: structured_access_log`)
- **Fluentd** → BigQuery / Cloud Logging
- **Vector** → Datadog / New Relic

Key fields for dashboards:
- `latency_ms` → p95/p99 latency SLIs
- `outcome` → error rate SLOs
- `tenant_id` → per-tenant usage and error tracking
- `movement_type` → business metrics (sale velocity, waste ratios)

## Extending to Low-Stock Alerts

To support real-time low-stock alerts across tenants, implement the following architecture:

### 1. Real-Time Event Pipeline

Use **Redis Streams** or **BullMQ** (already included in `docker-compose.yml`) as an event bus:

```
StockMovementService (after transaction commit)
  └── Publish "inventory.updated" event
        └── AlertWorker consumes event
              └── Checks: inventory.quantity < inventory.minLevel
                    └── If breached:
                          ├── Emit "stock.low" event
                          ├── Persist alert to `alert_log` table
                          └── Push notification (WebSocket/SSE/Email)
```

**Why this pattern?**
- Decouples inventory writes from alert processing (no latency added to sales)
- Supports retry logic and dead-letter queues for failed notifications
- Scales independently: add more alert workers during peak hours

### 2. PostgreSQL LISTEN/NOTIFY (Alternative)

For ultra-low latency without Redis, use a PostgreSQL trigger:

```sql
CREATE OR REPLACE FUNCTION notify_low_stock()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.quantity < COALESCE(NEW.min_level, 0) THEN
    PERFORM pg_notify('low_stock_alert', json_build_object(
      'tenant_id', NEW.tenant_id,
      'item_id', NEW.item_id,
      'location_id', NEW.location_id,
      'quantity', NEW.quantity,
      'min_level', NEW.min_level
    )::text);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER low_stock_trigger
AFTER UPDATE ON inventories
FOR EACH ROW
EXECUTE FUNCTION notify_low_stock();
```

A NestJS service would `LISTEN` on this channel and dispatch alerts. This avoids polling entirely but ties alert delivery to the DB connection lifecycle.

### 3. Cross-Tenant Parent Alerts

For parent accounts, create a **materialized view** refreshed every minute:

```sql
CREATE MATERIALIZED VIEW low_stock_aggregate AS
SELECT 
  t.parent_id,
  i.tenant_id,
  i.item_id,
  si.sku,
  si.name,
  i.quantity,
  i.min_level,
  t.name as location_name
FROM inventories i
JOIN stock_items si ON i.item_id = si.id
JOIN tenants t ON i.tenant_id = t.id
WHERE i.quantity < i.min_level;

CREATE INDEX idx_low_stock_parent ON low_stock_aggregate(parent_id);
```

Parent dashboards query this view for a **real-time snapshot** of low-stock items across all locations without hitting the transactional tables.

### 4. Recommended Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Event Bus | Redis Streams / BullMQ | Async alert pipeline |
| Alert Store | PostgreSQL `alert_log` table | Audit trail & deduplication |
| Real-time Push | Socket.io / SSE | Instant UI updates |
| Scheduled Digest | NestJS `@Cron` + Queue | Daily/weekly summary emails |
| Escalation | PagerDuty / Opsgenie webhook | Critical stockouts |

## Security Checklist

- [ ] Replace `TenantGuard` stub with JWT + RBAC (e.g., Casl)
- [ ] Add rate limiting (`@nestjs/throttler`) per tenant
- [ ] Encrypt sensitive fields (PII in `created_by`) at rest
- [ ] Rotate database credentials via secret manager
- [ ] Enable PostgreSQL SSL in production (`sslmode=require`)
- [ ] Audit RLS policy bypass attempts via `pg_stat_statements`

## License

MIT
