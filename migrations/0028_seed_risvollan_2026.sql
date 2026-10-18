-- Adds Risvollan's new "Risvollan 2026" layout alongside the existing
-- "Risvollan 2025" one (migrations/0015) — 18 holes, par 54, 1051 m,
-- sourced from UDisc. Verified against the old layout hole-by-hole (same
-- number + same distance): zero holes match, so this is a genuinely new
-- layout, not a correction — no physical_hole_id links apply, unlike
-- Tillerskogen/Jervskogen's shared-basket layouts.
INSERT INTO layouts (course_id, name)
SELECT id, 'Risvollan 2026' FROM courses WHERE name = 'Risvollan';

INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 1, 3, 58 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 2, 3, 37 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 3, 3, 72 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 4, 3, 55 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 5, 3, 50 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 6, 3, 57 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 7, 3, 74 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 8, 3, 59 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 9, 3, 56 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 10, 3, 72 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 11, 3, 52 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 12, 3, 56 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 13, 3, 55 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 14, 3, 63 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 15, 3, 57 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 16, 3, 79 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 17, 3, 52 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
INSERT INTO holes (layout_id, number, par, distance_meters)
SELECT layouts.id, 18, 3, 47 FROM layouts
JOIN courses ON courses.id = layouts.course_id
WHERE courses.name = 'Risvollan' AND layouts.name = 'Risvollan 2026';
