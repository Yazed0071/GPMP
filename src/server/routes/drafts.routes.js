import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { uploadFiles } from '../middleware/upload.js';
import {
  authorizeDraft,
  deleteDraft,
  downloadDraftFile,
  getDraft,
  saveDraft,
} from '../controllers/drafts.controller.js';

const router = Router();
router.use(requireAuth);

function uploadSubmissionFiles(req, res, next) {
  if (req.draftContext.kind === 'submission') return uploadFiles(req, res, next);
  next();
}

router.get('/:kind/:contextId', authorizeDraft, getDraft);
router.put('/:kind/:contextId', authorizeDraft, uploadSubmissionFiles, saveDraft);
router.delete('/:kind/:contextId', authorizeDraft, deleteDraft);
router.get('/:kind/:contextId/files/:fileId', authorizeDraft, downloadDraftFile);

export default router;
