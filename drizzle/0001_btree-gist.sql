-- Needed by the booking exclusion constraint (M3): lets a GiST index combine
-- equality on staff_id with overlap on a tstzrange.
CREATE EXTENSION IF NOT EXISTS btree_gist;
