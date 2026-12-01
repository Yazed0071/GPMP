import { query, withTransaction } from '../config/db.js';
import { getFileInfo } from '../middleware/upload.js';
import { assertGroupAccess, assertGroupNotArchived, isGroupSupervisor } from '../services/access.js';
import {
  DRAFT_SCOPE,
  consumeDraft,
  draftConflict,
  getDraftFiles,
  lockWritableDraftGroup,
  parseDraftJson,
  readDraftId,
  readDraftVersion,
  selectDraftFiles,
} from '../services/drafts.js';
import { HttpError } from '../utils/HttpError.js';
import { deleteStoredFile, getUploadPath, storedFileExists } from '../utils/paths.js';
import { checkMaxLength, oneOf } from '../utils/validate.js';

const KINDS = ['task', 'submission', 'announcement'];
const ANNOUNCEMENT_ROLES = ['All', 'Student', 'Supervisor', 'Examiner'];
const TEXT_MAX_BYTES = 65535;

function textField(value, label, maxLength = TEXT_MAX_BYTES) {
  if (value === null) return value;
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text.`);
  checkMaxLength(value, maxLength, label);
  if (Buffer.byteLength(value, 'utf8') > TEXT_MAX_BYTES) {
    throw new HttpError(400, `${label} is too long.`);
  }
  return value;
}

function optionalId(value, label) {
  if (value === null || value === '') return value;
  readDraftId(value, label);
  return value;
}

function optionalChoice(value, values, label) {
  if (value === null || value === '') return value;
  return oneOf(value, values, label);
}

const DRAFT_FIELDS = {
  task: {
    title: (value) => textField(value, 'Task title', 200),
    description: (value) => textField(value, 'Description'),
    dueDate: (value) => textField(value, 'Due date', 10),
    isMilestone: (value) => {
      if (typeof value !== 'boolean') throw new HttpError(400, 'Milestone must be true or false.');
      return value;
    },
    assignedToStudentId: (value) => optionalId(value, 'Assigned student id'),
  },
  submission: {
    source: (value) => textField(value, 'Link', 255),
    notes: (value) => textField(value, 'Notes'),
  },
  announcement: {
    title: (value) => textField(value, 'Title', 200),
    content: (value) => textField(value, 'Content', 10000),
    audience: (value) => optionalChoice(value, ['everyone', 'group', ...ANNOUNCEMENT_ROLES], 'Audience'),
    groupId: (value) => optionalId(value, 'Group id'),
    groupRole: (value) => optionalChoice(value, ANNOUNCEMENT_ROLES, 'Group audience'),
    targetRole: (value) => optionalChoice(value, ANNOUNCEMENT_ROLES, 'Audience'),
  },
};

// Check context and role before Multer receives any files.
export async function authorizeDraft(req, res, next) {
  const kind = oneOf(req.params.kind, KINDS, 'Draft kind');
  const { user } = req;
  res.set('Cache-Control', 'private, no-store');

  if (kind === 'announcement') {
    if (req.params.contextId !== '0') throw new HttpError(404, 'Draft context not found.');
    if (!['Administrator', 'Supervisor'].includes(user.role)) {
      throw new HttpError(403, 'You do not have permission to draft announcements.');
    }
    req.draftContext = { kind, id: 0 };
    next();
    return;
  }

  const id = readDraftId(req.params.contextId, 'Draft context id');
  let groupId = id;
  let task;
  if (kind === 'submission') {
    if (user.role !== 'Student') throw new HttpError(403, 'Only students can draft submissions.');
    [task] = await query('SELECT GroupID, Status FROM task WHERE TaskID = ?', [id]);
    if (!task) throw new HttpError(404, 'Task not found.');
    groupId = task.GroupID;
  }

  await assertGroupAccess(user, groupId);
  if (kind === 'task' && user.role !== 'Administrator' && user.role !== 'Student'
      && !(await isGroupSupervisor(user, groupId))) {
    throw new HttpError(403, "Only the group's supervisor or its students can add tasks.");
  }
  if (req.method === 'PUT') {
    await assertGroupNotArchived(user, groupId);
    if (task?.Status === 'Completed') {
      throw new HttpError(400, 'This task is already completed, so it cannot receive new submissions.');
    }
  }
  req.draftContext = { kind, id, groupId };
  next();
}

async function readData(req) {
  const { kind, id } = req.draftContext;
  const data = parseDraftJson(req.body.data, 'Draft data');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'Draft data must be an object.');
  }

  const fields = DRAFT_FIELDS[kind];
  for (const [field, value] of Object.entries(data)) {
    if (!Object.hasOwn(fields, field)) throw new HttpError(400, `Unknown draft field: ${field}`);
    fields[field](value);
  }

  if (kind === 'task' && data.assignedToStudentId) {
    const [student] = await query('SELECT 1 FROM student WHERE StudentID = ? AND GroupID = ?', [data.assignedToStudentId, id]);
    if (!student) throw new HttpError(400, 'The assigned student must be a member of this group.');
  }
  if (kind === 'announcement' && data.groupId &&
      (req.user.role === 'Supervisor' || !data.audience || data.audience === 'group')) {
    const groupId = await assertGroupAccess(req.user, data.groupId);
    await assertGroupNotArchived(req.user, groupId);
  }
  return data;
}

function fileForResponse({ id, fileName, fileSize, mimeType }) {
  return { id, fileName, fileSize, mimeType };
}

export async function getDraft(req, res) {
  const { kind, id } = req.draftContext;
  const rows = await query(
    `SELECT d.DraftID AS draftId, d.Version AS version, d.Data AS data, d.UpdatedAt AS updatedAt,
            f.DraftFileID AS id, f.FileName AS fileName, f.FileSize AS fileSize, f.MimeType AS mimeType
       FROM draft d LEFT JOIN draft_file f ON d.DraftID = f.DraftID
      WHERE d.OwnerID = ? AND d.Kind = ? AND d.ContextID = ? ORDER BY f.DraftFileID`,
    [req.user.id, kind, id]
  );
  const draft = rows[0];
  res.json(draft ? {
    id: draft.draftId,
    version: draft.version,
    updatedAt: draft.updatedAt,
    data: parseDraftJson(draft.data, 'Draft data'),
    files: rows.filter((row) => row.id !== null).map(fileForResponse),
  } : null);
}

export async function saveDraft(req, res) {
  const { kind, id, groupId } = req.draftContext;
  const data = await readData(req);
  const version = readDraftVersion(req.body.version, 0);
  const expectedId = req.body.id === undefined ? null : readDraftId(req.body.id);
  const uploads = (req.files || []).map(getFileInfo);
  if (kind !== 'submission' && req.body.retainFileIds !== undefined) {
    throw new HttpError(400, 'Only submission drafts can have attached files.');
  }

  const { draft, removed } = await withTransaction(async (conn) => {
    if (groupId !== undefined) {
      // Match the lock order of submission creation and group/task deletion.
      await lockWritableDraftGroup(conn, req.user, groupId);
    }
    if (kind === 'submission') {
      const [[task]] = await conn.query('SELECT Status FROM task WHERE TaskID = ? LOCK IN SHARE MODE', [id]);
      if (!task) throw new HttpError(404, 'Task not found.');
      if (task.Status === 'Completed') {
        throw new HttpError(400, 'This task is already completed, so it cannot receive new submissions.');
      }
    }
    // Insert first so concurrent first saves serialize on the unique owner/context key.
    const [saved] = await conn.query(
      `INSERT INTO draft (OwnerID, Kind, ContextID, GroupID, TaskID, Data)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE DraftID = LAST_INSERT_ID(DraftID), Data = VALUES(Data), Version = Version + 1`,
      [req.user.id, kind, id, kind === 'task' ? id : null, kind === 'submission' ? id : null, JSON.stringify(data)]
    );
    const draftId = saved.insertId;
    const [[{ version: savedVersion, updatedAt }]] = await conn.query(
      'SELECT Version AS version, UpdatedAt AS updatedAt FROM draft WHERE DraftID = ?', [draftId]
    );
    if ((expectedId !== null && draftId !== expectedId) || (version !== null && savedVersion - 1 !== version)) {
      throw draftConflict();
    }

    const files = kind === 'submission' ? await getDraftFiles(conn, draftId) : [];
    const { retained, removed } = selectDraftFiles(files, req.body.retainFileIds, uploads.length);
    if (removed.length) {
      await conn.query('DELETE FROM draft_file WHERE DraftID = ? AND DraftFileID IN (?)', [draftId, removed.map((file) => file.id)]);
    }
    for (const file of uploads) {
      const [inserted] = await conn.query(
        'INSERT INTO draft_file (DraftID, FileName, FilePath, FileSize, MimeType) VALUES (?, ?, ?, ?, ?)',
        [draftId, file.fileName, file.filePath, file.fileSize, file.mimeType]
      );
      retained.push({ ...file, id: inserted.insertId });
    }
    return { draft: { id: draftId, version: savedVersion, updatedAt, data, files: retained.map(fileForResponse) }, removed };
  });

  // Error middleware rolls back uncommitted uploads. From here the files belong to the draft.
  req.files = [];
  await Promise.all(removed.map((file) => deleteStoredFile(file.filePath)));
  res.json(draft);
}

export async function deleteDraft(req, res) {
  const { kind, id } = req.draftContext;
  const version = readDraftVersion(req.query.version);
  const expectedId = req.query.id === undefined ? null : readDraftId(req.query.id);
  const files = await withTransaction(async (conn) => {
    const [[draft]] = await conn.query(
      `SELECT DraftID AS id, Version AS version FROM draft WHERE ${DRAFT_SCOPE} FOR UPDATE`,
      [req.user.id, kind, id]
    );
    if (!draft) return [];
    if ((expectedId !== null && draft.id !== expectedId) || (version !== null && draft.version !== version)) {
      throw draftConflict();
    }
    const files = kind === 'submission' ? await getDraftFiles(conn, draft.id) : [];
    await consumeDraft(conn, draft);
    return files;
  });
  await Promise.all(files.map((file) => deleteStoredFile(file.filePath)));
  res.status(204).end();
}

export async function downloadDraftFile(req, res) {
  const { kind, id } = req.draftContext;
  const fileId = readDraftId(req.params.fileId, 'Draft file id');
  if (kind !== 'submission') throw new HttpError(404, 'Draft file not found.');

  const [file] = await query(
    `SELECT f.FileName AS fileName, f.FilePath AS filePath
       FROM draft_file f JOIN draft d ON d.DraftID = f.DraftID
      WHERE f.DraftFileID = ? AND d.OwnerID = ? AND d.Kind = ? AND d.ContextID = ?`,
    [fileId, req.user.id, kind, id]
  );
  if (!file || !storedFileExists(file.filePath)) throw new HttpError(404, 'Draft file not found.');
  res.download(getUploadPath(file.filePath), file.fileName, { cacheControl: false });
}
