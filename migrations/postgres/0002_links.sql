create table "link" (
  "id" text primary key not null,
  "slug" text not null unique,
  "url" text not null,
  "comment" text,
  "passwordHash" text,
  "forwardQuery" boolean not null default false,
  "cloaking" boolean not null default false,
  "confirm" boolean not null default false,
  "expiresAt" timestamptz,
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null
);
create index "link_createdAt_id_idx" on "link" ("createdAt", "id");

create table "setting" (
  "id" text primary key not null,
  "key" text not null unique,
  "value" text not null,
  "updatedAt" timestamptz not null
);

create table "visitHour" (
  "id" text primary key not null,
  "linkId" text not null references "link" ("id") on delete cascade,
  "hour" text not null,
  "count" integer not null,
  unique ("linkId", "hour")
);
create index "visitHour_hour_idx" on "visitHour" ("hour");

create table "visitDay" (
  "id" text primary key not null,
  "linkId" text not null references "link" ("id") on delete cascade,
  "day" text not null,
  "dimension" text not null,
  "value" text not null,
  "count" integer not null,
  unique ("linkId", "day", "dimension", "value")
);
create index "visitDay_day_idx" on "visitDay" ("day");
