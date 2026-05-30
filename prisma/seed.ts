import { PrismaClient, TenantType, MovementType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Clean slate (superuser bypasses RLS)
  await prisma.$executeRawUnsafe('TRUNCATE TABLE stock_movements, inventories, stock_items, tenants CASCADE');

  // Parent account
  const parent = await prisma.tenant.create({
    data: {
      name: 'Gourmet Restaurant Group HQ',
      type: TenantType.PARENT_ACCOUNT,
    },
  });

  // Locations
  const downtown = await prisma.tenant.create({
    data: {
      name: 'Downtown Location',
      type: TenantType.LOCATION,
      parentId: parent.id,
    },
  });

  const airport = await prisma.tenant.create({
    data: {
      name: 'Airport Location',
      type: TenantType.LOCATION,
      parentId: parent.id,
    },
  });

  // Stock items for Downtown
  const flour = await prisma.stockItem.create({
    data: {
      tenantId: downtown.id,
      sku: 'FLOUR-001',
      name: 'All Purpose Flour',
      unit: 'kg',
      category: 'Baking',
    },
  });

  const oliveOil = await prisma.stockItem.create({
    data: {
      tenantId: downtown.id,
      sku: 'OIL-EVO-001',
      name: 'Extra Virgin Olive Oil',
      unit: 'liter',
      category: 'Oils',
    },
  });

  // Stock items for Airport (same SKUs, separate tenant)
  const flourAirport = await prisma.stockItem.create({
    data: {
      tenantId: airport.id,
      sku: 'FLOUR-001',
      name: 'All Purpose Flour',
      unit: 'kg',
      category: 'Baking',
    },
  });

  // Initial inventory levels
  await prisma.inventory.createMany({
    data: [
      { tenantId: downtown.id, itemId: flour.id, locationId: downtown.id, quantity: 50.0, minLevel: 10.0, maxLevel: 100.0 },
      { tenantId: downtown.id, itemId: oliveOil.id, locationId: downtown.id, quantity: 20.0, minLevel: 5.0, maxLevel: 50.0 },
      { tenantId: airport.id, itemId: flourAirport.id, locationId: airport.id, quantity: 30.0, minLevel: 8.0, maxLevel: 80.0 },
    ],
  });

  // Seed movements
  await prisma.stockMovement.createMany({
    data: [
      { tenantId: downtown.id, itemId: flour.id, locationId: downtown.id, type: MovementType.RESTOCK, quantity: 50.0, reference: 'PO-001' },
      { tenantId: downtown.id, itemId: oliveOil.id, locationId: downtown.id, type: MovementType.RESTOCK, quantity: 20.0, reference: 'PO-002' },
      { tenantId: airport.id, itemId: flourAirport.id, locationId: airport.id, type: MovementType.RESTOCK, quantity: 30.0, reference: 'PO-003' },
    ],
  });

  console.log('Seed completed:');
  console.log(`- Parent: ${parent.name} (${parent.id})`);
  console.log(`- Downtown: ${downtown.id}`);
  console.log(`- Airport: ${airport.id}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
