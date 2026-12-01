DROP INDEX "expense_organization_id_idx";--> statement-breakpoint
CREATE INDEX "expense_organization_date_idx" ON "expense" USING btree ("organization_id","date");--> statement-breakpoint
CREATE INDEX "expense_organization_owner_date_idx" ON "expense" USING btree ("organization_id","owner_id","date");--> statement-breakpoint
CREATE INDEX "expense_owner_id_idx" ON "expense" USING btree ("owner_id");