-- Selectable colour themes: company default plus a personal override (null = follow company).
alter table companies add column default_palette text not null default 'aerionix' check (default_palette in ('aerionix','graphite','midnight','contrast'));
alter table users add column palette text check (palette in ('aerionix','graphite','midnight','contrast'));
