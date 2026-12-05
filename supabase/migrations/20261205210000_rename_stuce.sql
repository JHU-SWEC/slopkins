-- Shows the Bloomberg Student Center as "Student Center" rather than "Stuce"
-- (mirrors lib/halls.ts). The slug stays 'stuce': it is in URLs, menu
-- snapshots and the hashed food ids (stuceFoodId).

update public.dining_halls set name = 'Student Center' where slug = 'stuce';
