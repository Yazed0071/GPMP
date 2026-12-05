SET @group_project_stage_exists = EXISTS(
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_group' AND COLUMN_NAME = 'ProjectStage'
);
SET @group_project_stage_ddl = IF(@group_project_stage_exists, 'SELECT 1',
  'ALTER TABLE project_group ADD COLUMN ProjectStage ENUM(''GP1'',''GP2'') NULL DEFAULT NULL AFTER GroupName');
PREPARE group_project_stage_stmt FROM @group_project_stage_ddl;
EXECUTE group_project_stage_stmt;
DEALLOCATE PREPARE group_project_stage_stmt;
