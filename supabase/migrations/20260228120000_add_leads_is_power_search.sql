-- Add is_power_search to leads so we can route Power Search (Worker 5) leads separately
-- from the main AI pipeline (Worker 2).
ALTER TABLE leads
ADD COLUMN IF NOT EXISTS is_power_search boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN leads.is_power_search IS 'True when lead was created by GAS Worker 5 (Power Search). Used to exclude from Worker 2 and route to dedicated bulk AI worker.';
