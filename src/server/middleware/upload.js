import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { HttpError } from '../utils/HttpError.js';
import { UPLOAD_DIR } from '../utils/paths.js';

const MB = 1024 * 1024;
const DOCUMENT_MAX_MB = 20;
const VIDEO_MAX_MB = 200;
const POSTER_MAX_MB = 10;
export const MAX_FILES = 5;

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.csv',
  '.zip', '.rar', '.png', '.jpg', '.jpeg', '.gif',
];
export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'];
export const ALLOWED_POSTER_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

// Saves files as "<timestamp>-<random>.<ext>" so names never clash or reveal anything
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`);
  },
});

function onlyExtensions(allowed, message) {
  return (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(extension)) cb(null, true);
    else cb(new HttpError(400, message));
  };
}

function createUploader({ allowed, typeMessage, maxMb, limits }) {
  return multer({
    storage,
    limits: { fileSize: maxMb * MB, files: MAX_FILES, ...limits },
    fileFilter: onlyExtensions(allowed, typeMessage),
    defParamCharset: 'utf8', // keep Arabic and other non-English file names readable
  });
}

function toFriendlyError(err, { maxMb, fieldName, maxCount }) {
  if (!(err instanceof multer.MulterError)) return err;

  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      return new HttpError(400, `The file is too large (maximum ${maxMb} MB).`);
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_UNEXPECTED_FILE':
      return maxCount > 1
        ? new HttpError(400, `You can upload up to ${maxCount} files at a time (field "${fieldName}").`)
        : new HttpError(400, `Please upload one file using the form field "${fieldName}".`);
    default:
      return new HttpError(400, 'The upload could not be processed. Please try again.');
  }
}

function withFriendlyErrors(multerMiddleware, options) {
  return (req, res, next) => {
    multerMiddleware(req, res, (err) => {
      if (err) {
        next(toFriendlyError(err, options));
        return;
      }
      // exceptional flow: an empty (0-byte) file is damaged or was not read correctly.
      // The error handler deletes the stored files for us.
      const uploaded = req.file ? [req.file] : Array.isArray(req.files) ? req.files : [];
      if (uploaded.some((file) => file.size === 0)) {
        next(new HttpError(400, 'The file is empty or damaged. Please choose it again.'));
        return;
      }
      next();
    });
  };
}

const documentUploader = createUploader({
  allowed: ALLOWED_DOCUMENT_EXTENSIONS,
  typeMessage: 'This file type is not allowed.',
  maxMb: DOCUMENT_MAX_MB,
});

const chatUploader = createUploader({
  allowed: [...ALLOWED_DOCUMENT_EXTENSIONS, '.webp'],
  typeMessage: 'This file type is not allowed in chat.',
  maxMb: DOCUMENT_MAX_MB,
  limits: { fields: 3, fieldSize: 8 * 1024 },
});

const videoUploader = createUploader({
  allowed: ALLOWED_VIDEO_EXTENSIONS,
  typeMessage: 'This file type is not allowed. Please upload an MP4, WebM or MOV video.',
  maxMb: VIDEO_MAX_MB,
});

const posterUploader = createUploader({
  allowed: ALLOWED_POSTER_EXTENSIONS,
  typeMessage: 'Please upload the poster as a PNG, JPG or WebP image.',
  maxMb: POSTER_MAX_MB,
});

export const uploadPoster = withFriendlyErrors(posterUploader.single('poster'), {
  maxMb: POSTER_MAX_MB,
  fieldName: 'poster',
  maxCount: 1,
});

export const uploadFile = withFriendlyErrors(documentUploader.single('file'), {
  maxMb: DOCUMENT_MAX_MB,
  fieldName: 'file',
  maxCount: 1,
});

export const uploadFiles = withFriendlyErrors(documentUploader.array('files', MAX_FILES), {
  maxMb: DOCUMENT_MAX_MB,
  fieldName: 'files',
  maxCount: MAX_FILES,
});

export const uploadChatFiles = withFriendlyErrors(chatUploader.array('files', MAX_FILES), {
  maxMb: DOCUMENT_MAX_MB,
  fieldName: 'files',
  maxCount: MAX_FILES,
});

export const uploadVideo = withFriendlyErrors(videoUploader.single('video'), {
  maxMb: VIDEO_MAX_MB,
  fieldName: 'video',
  maxCount: 1,
});

/* Picks the values you need to save a row in the `file` table from a multer file. */
export function getFileInfo(file) {
  return {
    fileName: file.originalname.slice(0, 255), // the name shown to users
    filePath: file.filename, // the stored name inside uploads/
    fileSize: file.size,
    mimeType: file.mimetype ? file.mimetype.slice(0, 100) : null,
  };
}
