CREATE TABLE `asset_shares` (
	`asset_id` int NOT NULL,
	`user_id` int NOT NULL,
	`share` decimal(5,4) NOT NULL,
	CONSTRAINT `asset_shares_asset_id_user_id_pk` PRIMARY KEY(`asset_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `loan_shares` (
	`loan_id` varchar(32) NOT NULL,
	`user_id` int NOT NULL,
	`share` decimal(5,4) NOT NULL,
	CONSTRAINT `loan_shares_loan_id_user_id_pk` PRIMARY KEY(`loan_id`,`user_id`)
);
--> statement-breakpoint
ALTER TABLE `asset_shares` ADD CONSTRAINT `fk_asset_shares_asset` FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `asset_shares` ADD CONSTRAINT `fk_asset_shares_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_shares` ADD CONSTRAINT `fk_loan_shares_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_shares` ADD CONSTRAINT `fk_loan_shares_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;