CREATE TABLE `bank_holds` (
	`id` varchar(160) NOT NULL,
	`account_id` varchar(64) NOT NULL,
	`bank_ref` varchar(160) NOT NULL,
	`bought` date,
	`amount` decimal(14,2) NOT NULL,
	`original_amount` decimal(14,2),
	`original_currency` char(3),
	`label` varchar(255) NOT NULL,
	`place` varchar(120),
	`counted` tinyint NOT NULL DEFAULT 0,
	`origin` varchar(16) NOT NULL DEFAULT 'enablebanking',
	`checked_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `bank_holds_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_holds_account` ON `bank_holds` (`account_id`);--> statement-breakpoint
CREATE INDEX `idx_holds_ref` ON `bank_holds` (`bank_ref`);