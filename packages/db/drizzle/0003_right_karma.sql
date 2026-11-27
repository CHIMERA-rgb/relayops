CREATE TYPE "public"."delivery_attempt_status_new"
AS ENUM('started', 'succeeded', 'failed');
--> statement-breakpoint

ALTER TABLE "delivery_attempts"
ALTER COLUMN "status"
TYPE "public"."delivery_attempt_status_new"
USING "status"::text::"public"."delivery_attempt_status_new";
--> statement-breakpoint

DROP TYPE "public"."delivery_attempt_status";
--> statement-breakpoint

ALTER TYPE "public"."delivery_attempt_status_new"
RENAME TO "delivery_attempt_status";
--> statement-breakpoint

ALTER TABLE "deliveries"
DROP CONSTRAINT "deliveries_event_id_events_id_fk";
--> statement-breakpoint

ALTER TABLE "deliveries"
DROP CONSTRAINT "deliveries_endpoint_id_endpoints_id_fk";
--> statement-breakpoint

ALTER TABLE "deliveries"
ADD COLUMN "tenant_id" uuid;
--> statement-breakpoint

UPDATE "deliveries" AS d
SET "tenant_id" = e."tenant_id"
FROM "events" AS e
WHERE e."id" = d."event_id";
--> statement-breakpoint

ALTER TABLE "deliveries"
ALTER COLUMN "tenant_id" SET NOT NULL;
--> statement-breakpoint

-- Referans alınacak composite unique index'ler önce oluşturulmalı.
CREATE UNIQUE INDEX "events_tenant_id_id_unique"
ON "events" USING btree ("tenant_id", "id");
--> statement-breakpoint

CREATE UNIQUE INDEX "endpoints_tenant_id_id_unique"
ON "endpoints" USING btree ("tenant_id", "id");
--> statement-breakpoint

-- Artık PostgreSQL composite foreign key'leri kabul edebilir.
ALTER TABLE "deliveries"
ADD CONSTRAINT "deliveries_tenant_event_fk"
FOREIGN KEY ("tenant_id", "event_id")
REFERENCES "public"."events"("tenant_id", "id")
ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "deliveries"
ADD CONSTRAINT "deliveries_tenant_endpoint_fk"
FOREIGN KEY ("tenant_id", "endpoint_id")
REFERENCES "public"."endpoints"("tenant_id", "id")
ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

CREATE INDEX "deliveries_tenant_created_at_idx"
ON "deliveries" USING btree ("tenant_id", "created_at");
--> statement-breakpoint

ALTER TABLE "endpoints"
ADD CONSTRAINT "endpoints_max_attempts_positive"
CHECK ("endpoints"."max_attempts" > 0);
--> statement-breakpoint

ALTER TABLE "endpoints"
ADD CONSTRAINT "endpoints_secret_key_version_positive"
CHECK ("endpoints"."secret_key_version" > 0);
--> statement-breakpoint

ALTER TABLE "deliveries"
ADD CONSTRAINT "deliveries_attempt_count_within_limit"
CHECK ("deliveries"."attempt_count" <= "deliveries"."max_attempts");
--> statement-breakpoint

ALTER TABLE "delivery_attempts"
ADD CONSTRAINT "delivery_attempts_number_positive"
CHECK ("delivery_attempts"."attempt_number" > 0);
--> statement-breakpoint

ALTER TABLE "delivery_attempts"
ADD CONSTRAINT "delivery_attempts_duration_non_negative"
CHECK (
  "delivery_attempts"."duration_ms" IS NULL
  OR "delivery_attempts"."duration_ms" >= 0
);
--> statement-breakpoint

ALTER TABLE "delivery_attempts"
ADD CONSTRAINT "delivery_attempts_completion_consistency"
CHECK (
  (
    "delivery_attempts"."status" = 'started'
    AND "delivery_attempts"."finished_at" IS NULL
  )
  OR
  (
    "delivery_attempts"."status" <> 'started'
    AND "delivery_attempts"."finished_at" IS NOT NULL
  )
);