ALTER TABLE `assets` ADD `right_kind` varchar(12) DEFAULT 'pleine' NOT NULL;--> statement-breakpoint
ALTER TABLE `assets` ADD `right_share` decimal(5,4);--> statement-breakpoint
ALTER TABLE `assets` ADD `usufruct_birth` date;--> statement-breakpoint
ALTER TABLE `assets` ADD `usufruct_end` date;