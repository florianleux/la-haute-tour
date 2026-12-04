PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_disputes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`question_id` text,
	`statement` text NOT NULL,
	`submitted_answer` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`settled_at` integer,
	`noticed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_disputes`("id", "user_id", "question_id", "statement", "submitted_answer", "status", "created_at", "settled_at", "noticed_at") SELECT "id", "user_id", "question_id", COALESCE((SELECT "statement" FROM `questions` WHERE `questions`."id" = `disputes`."question_id"), ''), COALESCE((SELECT "submitted_answer" FROM `seen_questions` WHERE `seen_questions`."user_id" = `disputes`."user_id" AND `seen_questions`."question_id" = `disputes`."question_id"), ''), "status", "created_at", "settled_at", "noticed_at" FROM `disputes`;--> statement-breakpoint
DROP TABLE `disputes`;--> statement-breakpoint
ALTER TABLE `__new_disputes` RENAME TO `disputes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `disputes_status_idx` ON `disputes` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `disputes_user_question_unique` ON `disputes` (`user_id`,`question_id`);