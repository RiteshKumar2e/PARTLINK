CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text,
	`actor_org_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`summary` text,
	`metadata` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`actor_org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `audit_entity_idx` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `auth_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`purpose` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_tokens_hash_uq` ON `auth_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `inventory_images` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inv_images_item_idx` ON `inventory_images` (`item_id`);--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`manufacturer` text,
	`manufacturer_normalized` text,
	`part_number` text,
	`part_number_normalized` text,
	`model_number` text,
	`sku` text,
	`category` text NOT NULL,
	`description` text,
	`condition` text NOT NULL,
	`condition_notes` text,
	`quantity_available` integer DEFAULT 0 NOT NULL,
	`quantity_reserved` integer DEFAULT 0 NOT NULL,
	`min_order_quantity` integer DEFAULT 1 NOT NULL,
	`unit` text DEFAULT 'pcs' NOT NULL,
	`price_minor` integer,
	`currency` text DEFAULT 'INR' NOT NULL,
	`status` text DEFAULT 'pending_verification' NOT NULL,
	`visibility` text DEFAULT 'network' NOT NULL,
	`storage_location` text,
	`last_verified_at` integer,
	`archived_at` integer,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `inv_org_idx` ON `inventory_items` (`organization_id`);--> statement-breakpoint
CREATE INDEX `inv_pn_idx` ON `inventory_items` (`part_number_normalized`);--> statement-breakpoint
CREATE INDEX `inv_category_idx` ON `inventory_items` (`category`,`status`);--> statement-breakpoint
CREATE INDEX `inv_visibility_idx` ON `inventory_items` (`visibility`,`archived_at`);--> statement-breakpoint
CREATE TABLE `inventory_specs` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`value_text` text NOT NULL,
	`value_num` real,
	`unit` text,
	`canonical_value` real,
	`canonical_unit` text,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `inv_specs_item_idx` ON `inventory_specs` (`item_id`);--> statement-breakpoint
CREATE INDEX `inv_specs_key_idx` ON `inventory_specs` (`key`,`canonical_value`);--> statement-breakpoint
CREATE TABLE `listing_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`inventory_item_id` text NOT NULL,
	`reporter_org_id` text NOT NULL,
	`reporter_user_id` text,
	`reason` text NOT NULL,
	`details` text,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution_note` text,
	`resolved_by` text,
	`resolved_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`inventory_item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reporter_org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reporter_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reports_status_idx` ON `listing_reports` (`status`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`link` text,
	`read_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notif_user_idx` ON `notifications` (`user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`verification_status` text DEFAULT 'unverified' NOT NULL,
	`verification_note` text,
	`description` text,
	`contact_email` text,
	`phone` text,
	`website` text,
	`registration_number` text,
	`address_line` text,
	`city` text,
	`region` text,
	`country` text,
	`postal_code` text,
	`latitude` real,
	`longitude` real,
	`is_demo` integer DEFAULT false NOT NULL,
	`suspended_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `org_type_idx` ON `organizations` (`type`);--> statement-breakpoint
CREATE INDEX `org_geo_idx` ON `organizations` (`latitude`,`longitude`);--> statement-breakpoint
CREATE TABLE `part_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`organization_id` text NOT NULL,
	`created_by` text,
	`title` text NOT NULL,
	`part_name` text NOT NULL,
	`manufacturer` text,
	`part_number` text,
	`part_number_normalized` text,
	`category` text NOT NULL,
	`quantity` integer NOT NULL,
	`urgency` text DEFAULT 'normal' NOT NULL,
	`required_by` integer NOT NULL,
	`machine_info` text,
	`fulfilment_preference` text DEFAULT 'either' NOT NULL,
	`acceptable_conditions` text NOT NULL,
	`max_distance_km` integer,
	`notes` text,
	`status` text DEFAULT 'open' NOT NULL,
	`match_count` integer DEFAULT 0 NOT NULL,
	`accepted_quotation_id` text,
	`closed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`accepted_quotation_id`) REFERENCES `quotations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `req_reference_uq` ON `part_requests` (`reference`);--> statement-breakpoint
CREATE INDEX `req_org_idx` ON `part_requests` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `req_status_idx` ON `part_requests` (`status`,`required_by`);--> statement-breakpoint
CREATE INDEX `req_pn_idx` ON `part_requests` (`part_number_normalized`);--> statement-breakpoint
CREATE TABLE `procurements` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`request_id` text NOT NULL,
	`quotation_id` text NOT NULL,
	`buyer_org_id` text NOT NULL,
	`supplier_org_id` text NOT NULL,
	`inventory_item_id` text,
	`quantity` integer NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`total_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`fulfilment_method` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`completed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `part_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`quotation_id`) REFERENCES `quotations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buyer_org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`inventory_item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `proc_reference_uq` ON `procurements` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `proc_request_uq` ON `procurements` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `proc_quotation_uq` ON `procurements` (`quotation_id`);--> statement-breakpoint
CREATE INDEX `proc_buyer_idx` ON `procurements` (`buyer_org_id`,`status`);--> statement-breakpoint
CREATE INDEX `proc_supplier_idx` ON `procurements` (`supplier_org_id`,`status`);--> statement-breakpoint
CREATE TABLE `quotations` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`supplier_org_id` text NOT NULL,
	`inventory_item_id` text,
	`submitted_by` text,
	`part_description` text NOT NULL,
	`manufacturer` text,
	`part_number` text,
	`condition` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`availability_confirmed_at` integer,
	`fulfilment_method` text NOT NULL,
	`lead_time_note` text,
	`terms` text,
	`valid_until` integer NOT NULL,
	`status` text DEFAULT 'submitted' NOT NULL,
	`responded_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `part_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`inventory_item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `quote_request_idx` ON `quotations` (`request_id`,`status`);--> statement-breakpoint
CREATE INDEX `quote_supplier_idx` ON `quotations` (`supplier_org_id`,`status`);--> statement-breakpoint
CREATE TABLE `request_specs` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`value_text` text NOT NULL,
	`value_num` real,
	`unit` text,
	`canonical_value` real,
	`canonical_unit` text,
	`tolerance` real,
	FOREIGN KEY (`request_id`) REFERENCES `part_requests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `req_specs_request_idx` ON `request_specs` (`request_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`user_agent` text,
	`ip` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`job_title` text,
	`member_role` text DEFAULT 'member' NOT NULL,
	`email_verified_at` integer,
	`last_login_at` integer,
	`disabled_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_uq` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_org_idx` ON `users` (`organization_id`);