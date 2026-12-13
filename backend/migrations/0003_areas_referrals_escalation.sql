ALTER TABLE `organizations` ADD `industrial_area` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `referred_by_org_id` text;--> statement-breakpoint
CREATE INDEX `org_area_idx` ON `organizations` (`industrial_area`);--> statement-breakpoint
ALTER TABLE `part_requests` ADD `escalation_level` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `part_requests` ADD `last_escalated_at` integer;