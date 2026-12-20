CREATE TABLE `rental_units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`property_id` varchar(32) NOT NULL,
	`name` varchar(120) NOT NULL,
	`surface` decimal(8,2),
	`rent_monthly` decimal(12,2),
	`deposit` decimal(12,2),
	`lease_kind` varchar(24),
	`lease_start` date,
	`next_rent_revision` date,
	`vacant` tinyint NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `rental_units_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_rental_units_property` ON `rental_units` (`property_id`);