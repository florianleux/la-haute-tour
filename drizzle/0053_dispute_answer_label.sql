-- SQLite n'ajoute une colonne NOT NULL qu'avec une valeur par défaut : la chaîne
-- vide le temps de l'ajout, aussitôt remplacée par la réponse affichée de la
-- question. Le code l'écrit toujours à l'ouverture d'une contestation.
ALTER TABLE `disputes` ADD `answer_label` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `disputes` SET `answer_label` = COALESCE((SELECT `answer_label` FROM `questions` WHERE `questions`.`id` = `disputes`.`question_id`), '');
