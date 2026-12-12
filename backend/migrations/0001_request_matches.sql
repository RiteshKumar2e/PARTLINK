CREATE TABLE `request_matches` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`inventory_item_id` text NOT NULL,
	`tier` text NOT NULL,
	`distance_km` real,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `part_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`inventory_item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `req_match_uq` ON `request_matches` (`request_id`,`inventory_item_id`);--> statement-breakpoint
CREATE INDEX `req_match_org_idx` ON `request_matches` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `quote_active_uq` ON `quotations` (`request_id`,`supplier_org_id`) WHERE status = 'submitted';