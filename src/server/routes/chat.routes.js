import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  receiveChatAttachments,
  downloadAttachment,
  editMessage,
  listChannels,
  getChatUnreadCount,
  listMessages,
  sendMessage,
  markRead,
  deleteMessage,
} from '../controllers/chat.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/channels', listChannels);
router.get('/unread-count', getChatUnreadCount);
router.get('/messages', listMessages);
router.post('/messages', receiveChatAttachments, sendMessage);
router.patch('/messages/:id', editMessage);
router.delete('/messages/:id', deleteMessage);
router.get('/attachments/:id/download', downloadAttachment);
router.patch('/read', markRead);

export default router;
