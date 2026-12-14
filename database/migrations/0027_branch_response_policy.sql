ALTER TABLE bookkaro.branches ADD COLUMN response_policy jsonb;
ALTER TABLE bookkaro.branches ADD CONSTRAINT response_policy_object
  CHECK (response_policy IS NULL OR jsonb_typeof(response_policy)='object');
