CREATE TABLE `boss_duels` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`round` integer NOT NULL,
	`turn` integer NOT NULL,
	`rounds_won` integer NOT NULL,
	`stall_at` integer NOT NULL,
	`said` text NOT NULL,
	`expires_at` integer,
	`round_end` text,
	`submitted_answer` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
