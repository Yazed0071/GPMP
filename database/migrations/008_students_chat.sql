-- Enable a separate student-only channel without changing existing messages.
SET @students_chat_check_exists = EXISTS(
  SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_message' AND CONSTRAINT_NAME = 'chk_chat_type'
);
SET @students_chat_check_ready = EXISTS(
  SELECT 1 FROM information_schema.CHECK_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_chat_type' AND CHECK_CLAUSE LIKE '%Students%'
);
SET @students_chat_ddl = IF(
  @students_chat_check_ready,
  'SELECT 1',
  CONCAT('ALTER TABLE chat_message ', IF(@students_chat_check_exists,
    IF(VERSION() LIKE '%MariaDB%', 'DROP CONSTRAINT chk_chat_type, ', 'DROP CHECK chk_chat_type, '), ''),
    'ADD CONSTRAINT chk_chat_type CHECK (MsgType IN (''Group'', ''Staff'', ''Students''))')
);
PREPARE students_chat_stmt FROM @students_chat_ddl;
EXECUTE students_chat_stmt;
DEALLOCATE PREPARE students_chat_stmt;
