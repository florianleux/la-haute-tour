CREATE TABLE `gifts` (
	`user_id` integer NOT NULL,
	`gift` text NOT NULL,
	`given_at` integer NOT NULL,
	`noticed_at` integer,
	PRIMARY KEY(`user_id`, `gift`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
