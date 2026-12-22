CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`roster` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `marks` (
	`sid` text NOT NULL,
	`num` text NOT NULL,
	`status` text NOT NULL,
	`time` integer NOT NULL,
	`note` text NOT NULL,
	PRIMARY KEY(`sid`, `num`)
);
--> statement-breakpoint
CREATE TABLE `owner` (
	`id` integer PRIMARY KEY NOT NULL,
	`uid` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rounds` (
	`id` text PRIMARY KEY NOT NULL,
	`course` text NOT NULL,
	`roster` text NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`secret` text NOT NULL
);
