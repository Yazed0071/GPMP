-- Set account ownership on the server only.
CREATE TABLE IF NOT EXISTS app_owner (
  OwnerID TINYINT PRIMARY KEY,
  UserID INT NOT NULL UNIQUE,
  CONSTRAINT chk_app_owner_singleton CHECK (OwnerID = 1),
  CONSTRAINT fk_app_owner_user FOREIGN KEY (UserID) REFERENCES `user`(UserID) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS protect_owner_account;
CREATE TRIGGER protect_owner_account BEFORE UPDATE ON `user`
FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM app_owner WHERE UserID = OLD.UserID)
     AND (NEW.IsActive <> 1 OR NEW.Role <> 'Administrator') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The owner account cannot be deactivated or demoted.';
  END IF;
END;
