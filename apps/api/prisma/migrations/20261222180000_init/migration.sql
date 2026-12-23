-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Marketplace" AS ENUM ('OZON', 'WB');

-- CreateEnum
CREATE TYPE "OperationType" AS ENUM ('SALE', 'RETURN', 'COMMISSION', 'LOGISTICS', 'STORAGE', 'ADVERTISING', 'OTHER');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "products" (
    "id" SERIAL NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "lead_time_days" INTEGER NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listings" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "external_id" TEXT NOT NULL,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplies" (
    "id" SERIAL NOT NULL,
    "external_id" TEXT NOT NULL,
    "product_id" INTEGER NOT NULL,
    "received_at" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" INTEGER NOT NULL,

    CONSTRAINT "supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incoming_supplies" (
    "external_id" TEXT NOT NULL,
    "listing_id" INTEGER NOT NULL,
    "expected_at" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "incoming_supplies_pkey" PRIMARY KEY ("external_id")
);

-- CreateTable
CREATE TABLE "operations" (
    "id" SERIAL NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "external_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "OperationType" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "amount" INTEGER NOT NULL,
    "listing_id" INTEGER,
    "listing_external_id" TEXT,

    CONSTRAINT "operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_snapshots" (
    "listing_id" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "stock_snapshots_pkey" PRIMARY KEY ("listing_id","date")
);

-- CreateTable
CREATE TABLE "import_runs" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'RUNNING',
    "is_demo" BOOLEAN NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "received" INTEGER NOT NULL DEFAULT 0,
    "inserted" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "control_total" BIGINT,
    "error" TEXT,

    CONSTRAINT "import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_calls" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "model" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "tools_used" TEXT[],
    "unverified_numbers" TEXT[],
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "assistant_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "listings_product_id_idx" ON "listings"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "listings_marketplace_external_id_key" ON "listings"("marketplace", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplies_external_id_key" ON "supplies"("external_id");

-- CreateIndex
CREATE INDEX "supplies_product_id_received_at_idx" ON "supplies"("product_id", "received_at");

-- CreateIndex
CREATE INDEX "incoming_supplies_listing_id_expected_at_idx" ON "incoming_supplies"("listing_id", "expected_at");

-- CreateIndex
CREATE INDEX "operations_date_listing_id_idx" ON "operations"("date", "listing_id");

-- CreateIndex
CREATE INDEX "operations_listing_id_date_idx" ON "operations"("listing_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "operations_marketplace_external_id_key" ON "operations"("marketplace", "external_id");

-- CreateIndex
CREATE INDEX "import_runs_source_started_at_idx" ON "import_runs"("source", "started_at");

-- AddForeignKey
ALTER TABLE "listings" ADD CONSTRAINT "listings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incoming_supplies" ADD CONSTRAINT "incoming_supplies_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_snapshots" ADD CONSTRAINT "stock_snapshots_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Правила, которые Prisma не умеет описывать в схеме
ALTER TABLE "supplies" ADD CONSTRAINT "supplies_positive" CHECK ("quantity" > 0 AND "unit_cost" > 0);
ALTER TABLE "incoming_supplies" ADD CONSTRAINT "incoming_positive" CHECK ("quantity" > 0);
ALTER TABLE "stock_snapshots" ADD CONSTRAINT "stock_not_negative" CHECK ("quantity" >= 0);
ALTER TABLE "operations" ADD CONSTRAINT "operations_sign" CHECK (
  ("type" = 'SALE' AND "amount" >= 0 AND "quantity" > 0)
  OR ("type" = 'RETURN' AND "amount" <= 0 AND "quantity" > 0)
  OR ("type" NOT IN ('SALE', 'RETURN') AND "quantity" = 0)
);

-- Себестоимость единицы на дату: средневзвешенная по всем поступлениям к этой дате.
-- Единственное место, где она определяется (docs/adr/0003).
CREATE VIEW "product_cost_history" AS
SELECT
  product_id,
  received_at AS valid_from,
  LEAD(received_at) OVER (PARTITION BY product_id ORDER BY received_at) AS valid_to,
  SUM(total_cost) OVER w / SUM(quantity) OVER w AS unit_cost
FROM (
  SELECT product_id, received_at, SUM(quantity)::numeric AS quantity, SUM(quantity::numeric * unit_cost) AS total_cost
  FROM "supplies"
  GROUP BY product_id, received_at
) AS daily
WINDOW w AS (PARTITION BY product_id ORDER BY received_at);
