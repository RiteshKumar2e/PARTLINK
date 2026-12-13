ALTER TABLE `inventory_images` ADD `data` blob;--> statement-breakpoint
CREATE INDEX `inv_images_file_idx` ON `inventory_images` (`file_name`);--> statement-breakpoint
ALTER TABLE `inventory_items` ADD `code` text;--> statement-breakpoint
-- Existing parts get a label code too (new parts get one when they are created).
UPDATE `inventory_items` SET `code` = 'PL-' || upper(hex(randomblob(4))) WHERE `code` IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `inv_code_uq` ON `inventory_items` (`code`);