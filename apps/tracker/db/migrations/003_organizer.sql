-- Journal tasks, shopping lists, notes, and the write counter.
-- Run after 002_habit_intervals.sql. Safe to rerun.

BEGIN;

CREATE TABLE IF NOT EXISTS tracker_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL REFERENCES tracker_users(id) ON DELETE CASCADE,
    kind VARCHAR(8) NOT NULL DEFAULT 'task',
    content VARCHAR(500) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'open',
    log_date DATE,
    log_month VARCHAR(7),
    priority BOOLEAN NOT NULL DEFAULT FALSE,
    position INTEGER NOT NULL DEFAULT 0,
    migrated_from UUID,
    due_date DATE,
    due_time VARCHAR(5),
    calendar_added_for VARCHAR(16),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tracker_tasks_kind_check CHECK (kind IN ('task', 'event', 'note')),
    CONSTRAINT tracker_tasks_status_check CHECK (status IN ('open', 'done', 'migrated', 'scheduled', 'dropped')),
    -- An entry sits on a day, or waits in the future log for a month. Never both.
    CONSTRAINT tracker_tasks_home_check CHECK ((log_date IS NULL) <> (log_month IS NULL))
);

CREATE TABLE IF NOT EXISTS tracker_shopping_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL REFERENCES tracker_users(id) ON DELETE CASCADE,
    list VARCHAR(12) NOT NULL,
    name VARCHAR(120) NOT NULL,
    quantity VARCHAR(40),
    category VARCHAR(40),
    note VARCHAR(500),
    source VARCHAR(120),
    position INTEGER NOT NULL DEFAULT 0,
    checked_at TIMESTAMPTZ,
    -- Cleared items stay around (hidden) so they can be suggested next time.
    cleared_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tracker_shopping_list_check CHECK (list IN ('groceries', 'buy', 'think'))
);

CREATE TABLE IF NOT EXISTS tracker_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL REFERENCES tracker_users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    tags TEXT[] NOT NULL DEFAULT '{}',
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ,
    -- Bumped on every save, so two devices can't silently overwrite each other.
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tracker_notes_body_check CHECK (char_length(body) <= 50000)
);

CREATE TABLE IF NOT EXISTS tracker_rate_limits (
    user_id TEXT PRIMARY KEY REFERENCES tracker_users(id) ON DELETE CASCADE,
    window_start TIMESTAMPTZ NOT NULL,
    writes INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tracker_tasks_user_date ON tracker_tasks (user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_tracker_shopping_user_list ON tracker_shopping_items (user_id, list);
CREATE INDEX IF NOT EXISTS idx_tracker_notes_user_updated ON tracker_notes (user_id, updated_at DESC);

COMMIT;
