-- Initial Migration: Multi-Tenant Inventory Schema with RLS
-- Created: 2025-05-29

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- TENANT TABLES
-- ============================================

CREATE TABLE "accounts" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL UNIQUE,
    "plan" TEXT NOT NULL DEFAULT 'basic',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE "locations" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_locations_account_id" ON "locations"("account_id");

CREATE TABLE "users" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" UUID REFERENCES "locations"("id"),
    "email" TEXT NOT NULL UNIQUE,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'manager',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_users_account_id" ON "users"("account_id");
CREATE INDEX "idx_users_email" ON "users"("email");

-- ============================================
-- INVENTORY TABLES
-- ============================================

CREATE TABLE "stock_items" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "location_id" UUID NOT NULL REFERENCES "locations"("id") ON DELETE CASCADE,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'general',
    "unit_of_measure" TEXT NOT NULL DEFAULT 'unit',
    "current_quantity" DECIMAL(10, 3) NOT NULL DEFAULT 0,
    "min_threshold" DECIMAL(10, 3) NOT NULL DEFAULT 0,
    "max_threshold" DECIMAL(10, 3),
    "reorder_point" DECIMAL(10, 3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(10, 2),
    "supplier" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT "unique_sku_per_location" UNIQUE ("location_id", "sku")
);

CREATE TABLE "stock_movements" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "location_id" UUID NOT NULL REFERENCES "locations"("id") ON DELETE CASCADE,
    "stock_item_id" UUID NOT NULL REFERENCES "stock_items"("id") ON DELETE CASCADE,
    "type" TEXT NOT NULL,
    "quantity" DECIMAL(10, 3) NOT NULL,
    "previous_quantity" DECIMAL(10, 3) NOT NULL,
    "new_quantity" DECIMAL(10, 3) NOT NULL,
    "unit_cost" DECIMAL(10, 2),
    "total_cost" DECIMAL(10, 2),
    "reference_id" TEXT,
    "reason" TEXT,
    "performed_by" TEXT NOT NULL,
    "performed_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_movements_location_item_date" ON "stock_movements"("location_id", "stock_item_id", "performed_at");
CREATE INDEX "idx_movements_location_type_date" ON "stock_movements"("location_id", "type", "performed_at");

CREATE TABLE "stock_alerts" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "location_id" UUID NOT NULL REFERENCES "locations"("id") ON DELETE CASCADE,
    "stock_item_id" UUID NOT NULL REFERENCES "stock_items"("id") ON DELETE CASCADE,
    "alert_type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "message" TEXT NOT NULL,
    "is_resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolved_at" TIMESTAMPTZ,
    "resolved_by" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX "idx_alerts_location_resolved" ON "stock_alerts"("location_id", "is_resolved", "created_at");
CREATE INDEX "idx_alerts_item_type" ON "stock_alerts"("stock_item_id", "alert_type");

-- ============================================
-- ROW-LEVEL SECURITY (RLS) SETUP
-- ============================================

-- Create application role (non-superuser)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inventory_app') THEN
        CREATE ROLE inventory_app WITH LOGIN PASSWORD 'inventory_app_secret';
    END IF;
END
$$;

-- Grant schema usage and table permissions
GRANT USAGE ON SCHEMA public TO inventory_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO inventory_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO inventory_app;

-- Function to get current tenant from session variable
CREATE OR REPLACE FUNCTION current_location_id()
RETURNS UUID AS $$
BEGIN
    RETURN NULLIF(current_setting('app.location_id', true), '')::UUID;
EXCEPTION
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Function to get current account (for aggregate views)
CREATE OR REPLACE FUNCTION current_account_id()
RETURNS UUID AS $$
BEGIN
    RETURN NULLIF(current_setting('app.account_id', true), '')::UUID;
EXCEPTION
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Function to set tenant context
CREATE OR REPLACE FUNCTION set_tenant_context(p_location_id UUID, p_account_id UUID)
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('app.location_id', p_location_id::TEXT, false);
    PERFORM set_config('app.account_id', p_account_id::TEXT, false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- RLS POLICIES FOR TENANT ISOLATION
-- ============================================

-- LOCATIONS: Account-level access (parent can see all locations in account)
ALTER TABLE "locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "locations" FORCE ROW LEVEL SECURITY;

CREATE POLICY "locations_account_isolation" ON "locations"
    FOR ALL
    TO inventory_app
    USING ("account_id" = current_account_id())
    WITH CHECK ("account_id" = current_account_id());

-- STOCK ITEMS: Location-level access (each location sees only its own items)
ALTER TABLE "stock_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "stock_items_location_isolation" ON "stock_items"
    FOR ALL
    TO inventory_app
    USING ("location_id" = current_location_id())
    WITH CHECK ("location_id" = current_location_id());

-- STOCK MOVEMENTS: Location-level access
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movements" FORCE ROW LEVEL SECURITY;

CREATE POLICY "stock_movements_location_isolation" ON "stock_movements"
    FOR ALL
    TO inventory_app
    USING ("location_id" = current_location_id())
    WITH CHECK ("location_id" = current_location_id());

-- STOCK ALERTS: Location-level access
ALTER TABLE "stock_alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_alerts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "stock_alerts_location_isolation" ON "stock_alerts"
    FOR ALL
    TO inventory_app
    USING ("location_id" = current_location_id())
    WITH CHECK ("location_id" = current_location_id());

-- USERS: Account-level access
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;

CREATE POLICY "users_account_isolation" ON "users"
    FOR ALL
    TO inventory_app
    USING ("account_id" = current_account_id())
    WITH CHECK ("account_id" = current_account_id());

-- ============================================
-- ADMIN BYPASS FUNCTION (for aggregate queries)
-- ============================================

CREATE OR REPLACE FUNCTION get_account_stock_levels(p_account_id UUID)
RETURNS TABLE (
    location_id UUID,
    location_name TEXT,
    item_count BIGINT,
    total_value DECIMAL,
    low_stock_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        l.id,
        l.name,
        COUNT(si.id),
        COALESCE(SUM(si.current_quantity * si.unit_cost), 0),
        COUNT(CASE WHEN si.current_quantity <= si.reorder_point THEN 1 END)
    FROM locations l
    LEFT JOIN stock_items si ON l.id = si.location_id AND si.is_active = true
    WHERE l.account_id = p_account_id
    GROUP BY l.id, l.name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get cross-location aggregate (bypasses RLS)
CREATE OR REPLACE FUNCTION get_account_aggregate_movements(
    p_account_id UUID,
    p_start_date TIMESTAMPTZ,
    p_end_date TIMESTAMPTZ
)
RETURNS TABLE (
    movement_type TEXT,
    total_quantity DECIMAL,
    total_value DECIMAL,
    location_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        sm.type,
        COALESCE(SUM(sm.quantity), 0),
        COALESCE(SUM(sm.total_cost), 0),
        COUNT(DISTINCT sm.location_id)
    FROM stock_movements sm
    JOIN locations l ON sm.location_id = l.id
    WHERE l.account_id = p_account_id
      AND sm.performed_at BETWEEN p_start_date AND p_end_date
    GROUP BY sm.type;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_accounts_updated_at BEFORE UPDATE ON "accounts"
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_locations_updated_at BEFORE UPDATE ON "locations"
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON "users"
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_stock_items_updated_at BEFORE UPDATE ON "stock_items"
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
