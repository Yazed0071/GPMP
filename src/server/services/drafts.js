import { HttpError } from '../utils/HttpError.js';
import { toInt } from '../utils/validate.js';
import { MAX_FILES } from '../middleware/upload.js';
import { assertGroupNotArchived } from './access.js';

export const DRAFT_SCOPE = 'OwnerID = ? AND Kind = ? AND ContextID = ?';
const POSITIVE_INT = { min: 1, max: 2147483647 };

export function readDraftId(value, label = 'Draft id') {
  return toInt(value, label, POSITIVE_INT);
}

export function readDraftVersion(value, min = 1) {
  if (value === undefined) return null;
  return toInt(value, 'Draft version', { ...POSITIVE_INT, min });
}

export function draftConflict() {
  return new HttpError(409, 'This draft has changed. Reopen it to load the latest version.');
}

export function parseDraftJson(value, label) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new HttpError(400, `${label} must be valid JSON.`);
  }
}

export async function getDraftFiles(conn, draftId) {
  const [rows] = await conn.query(
    `SELECT DraftFileID AS id, FileName AS fileName, FilePath AS filePath,
            FileSize AS fileSize, MimeType AS mimeType
       FROM draft_file WHERE DraftID = ? ORDER BY DraftFileID`,
    [draftId]
  );
  return rows;
}

export function selectDraftFiles(files, retainFileIds, newFileCount) {
  const ids = parseDraftJson(retainFileIds, 'Retained file ids');
  if (ids !== undefined && (!Array.isArray(ids) || ids.length > MAX_FILES)) {
    throw new HttpError(400, `Retained file ids must be an array of up to ${MAX_FILES} file ids.`);
  }

  const retainedIds = ids === undefined ? new Set(files.map((file) => file.id))
    : new Set(ids.map((id) => readDraftId(id, 'Draft file id')));
  const retained = files.filter((file) => retainedIds.has(file.id));
  if (retained.length !== retainedIds.size) {
    throw new HttpError(400, 'A retained file does not belong to this draft.');
  }
  if (retained.length + newFileCount > MAX_FILES) {
    throw new HttpError(400, `You can attach up to ${MAX_FILES} files.`);
  }
  return { retained, removed: files.filter((file) => !retainedIds.has(file.id)) };
}

export async function lockDraftForPublishing(conn, req, kind, contextId) {
  const { draftId, draftVersion } = req.body;
  const version = readDraftVersion(draftVersion);
  if (draftId === undefined) {
    if (version !== null) throw new HttpError(400, 'Draft id is required when publishing a draft.');
    return null;
  }

  const id = readDraftId(draftId);
  const [[draft]] = await conn.query(
    `SELECT DraftID AS id, Version AS version FROM draft WHERE ${DRAFT_SCOPE} FOR UPDATE`,
    [req.user.id, kind, contextId]
  );
  if (draft?.id !== id) throw new HttpError(404, 'Draft not found.');
  if (version !== null && version !== draft.version) throw draftConflict();
  return draft;
}

export async function consumeDraft(conn, draft) {
  if (draft) await conn.query('DELETE FROM draft WHERE DraftID = ?', [draft.id]);
}

// Keep the current group and membership valid through the write, including after an upload.
export async function lockWritableDraftGroup(conn, user, groupId, { exclusive = false } = {}) {
  const lock = exclusive ? 'FOR UPDATE' : 'LOCK IN SHARE MODE';
  const [[group]] = await conn.query(`SELECT SupervisorID FROM project_group WHERE GroupID = ? ${lock}`, [groupId]);
  if (!group) throw new HttpError(404, 'Group not found.');
  if (user.role === 'Supervisor' && user.supervisorId !== group.SupervisorID) {
    throw new HttpError(403, 'You do not have access to this group');
  }
  if (user.role === 'Student') {
    const [[student]] = await conn.query(
      'SELECT GroupID FROM student WHERE StudentID = ? AND UserID = ? LOCK IN SHARE MODE', [user.studentId, user.id]
    );
    if (student?.GroupID !== groupId) throw new HttpError(403, 'You do not have access to this group');
  }
  await assertGroupNotArchived(user, groupId, conn);
  return group;
}

// The caller holds the group lock while finding staged files and deleting their parent.
export async function getSubmissionDraftPaths(conn, groupId, taskId = null) {
  const [rows] = await conn.query(
    `SELECT f.FilePath FROM draft_file f
       JOIN draft d ON d.DraftID = f.DraftID
       JOIN task t ON t.TaskID = d.TaskID
      WHERE t.GroupID = ? AND (? IS NULL OR t.TaskID = ?)`,
    [groupId, taskId, taskId]
  );
  return rows.map((row) => row.FilePath);
}
