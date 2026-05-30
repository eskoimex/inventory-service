-- CreateEnum
CREATE TYPE "TenantType" AS ENUM ('LOCATION', 'PARENT_ACCOUNT');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('SALE', 'RESTOCK', 'WASTE', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "TenantType" NOT NULL,
    "parent_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "stock_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" TEXT NOT NULL,
    "category" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_tenant_id_sku_key" ON "stock_items"("tenant_id", "sku");

-- CreateIndex
CREATE INDEX "stock_items_tenant_id_category_idx" ON "stock_items"("tenant_id", "category");

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "inventories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "reserved_qty" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "min_level" DECIMAL(10,3),
    "max_level" DECIMAL(10,3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventories_tenant_id_item_id_location_id_key" ON "inventories"("tenant_id", "item_id", "location_id");

-- CreateIndex: Critical composite index for inventory lookups
CREATE INDEX "inventories_tenant_id_item_id_location_id_idx" ON "inventories"("tenant_id", "item_id", "location_id");

-- CreateIndex: Supports low-stock alert queries
CREATE INDEX "inventories_tenant_id_quantity_idx" ON "inventories"("tenant_id", "quantity");

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "type" "MovementType" NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "unit_cost" DECIMAL(10,2),
    "reference" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: Time-series queries for recent movements per tenant
CREATE INDEX "stock_movements_tenant_id_created_at_idx" ON "stock_movements"("tenant_id", "created_at");

-- CreateIndex: Item history lookups
CREATE INDEX "stock_movements_tenant_id_item_id_location_id_created_at_idx" ON "stock_movements"("tenant_id", "item_id", "location_id", "created_at");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enable Row Level Security on all tenant-scoped tables
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;

-- Helper function: returns current tenant plus all children (for parent aggregate views)
CREATE OR REPLACE FUNCTION get_current_tenant_and_children() RETURNS TEXT[] AS $$
DECLARE
  current_tenant TEXT;
BEGIN
  current_tenant := current_setting('app.current_tenant', true);
  RETURN ARRAY(
    SELECT id FROM tenants 
    WHERE id = current_tenant OR parent_id = current_tenant
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS Policies: tenant isolation with parent inheritance
CREATE POLICY tenant_isolation_tenants ON tenants
  USING (id = ANY(get_current_tenant_and_children()));

CREATE POLICY tenant_isolation_stock_items ON stock_items
  USING (tenant_id = ANY(get_current_tenant_and_children()));

CREATE POLICY tenant_isolation_inventories ON inventories
  USING (tenant_id = ANY(get_current_tenant_and_children()));

CREATE POLICY tenant_isolation_stock_movements ON stock_movements
  USING (tenant_id = ANY(get_current_tenant_and_children()));
