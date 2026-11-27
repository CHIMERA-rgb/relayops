CREATE TABLE "tenant_api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "tenant_api_keys" ADD CONSTRAINT "tenant_api_keys_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_api_keys_key_hash_unique" ON "tenant_api_keys" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "tenant_api_keys_prefix_idx" ON "tenant_api_keys" USING btree ("key_prefix");--> statement-breakpoint
CREATE INDEX "tenant_api_keys_tenant_created_idx" ON "tenant_api_keys" USING btree ("tenant_id","created_at");