import { Server } from 'socket.io';
import { config } from './config/env.js';
import { query } from './config/db.js';
import { verifyToken } from './middleware/auth.js';
import { loadUserContext } from './services/access.js';
import { getStaffChatChannels } from './services/staffChat.js';
import { emitNotificationSync } from './controllers/notifications.controller.js';

let io = null;

// Works out the chat rooms a user belongs to, e.g. ['group:1', 'students:1']
async function getChatRooms(user) {
  if (user.role === 'Student' && user.groupId) {
    return [`group:${user.groupId}`, `students:${user.groupId}`];
  }

  const rooms = (await getStaffChatChannels(user)).map(({ groupId }) => `staff:${groupId}`);
  if (user.role === 'Supervisor' && user.supervisorId) {
    const rows = await query('SELECT GroupID FROM project_group WHERE SupervisorID = ?', [user.supervisorId]);
    rooms.push(...rows.map((row) => `group:${row.GroupID}`));
  }

  return rooms;
}

/* Starts Socket.IO on the same HTTP server as Express (called once in server.js). */
export function initSocket(httpServer) {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: config.clientUrl, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const payload = verifyToken(socket.handshake.auth?.token);
      if (!payload) return next(new Error('Please sign in to continue.'));

      const user = await loadUserContext(payload.id);
      if (!user) return next(new Error('Your account is not active.'));
      // A password change raises TokenVersion, so tokens from before the change are refused
      if ((payload.v ?? 0) !== user.tokenVersion) return next(new Error('Please sign in again.'));

      socket.data.user = user;
      socket.join(`user:${user.id}`);
      socket.join(await getChatRooms(user));
      next();
    } catch (err) {
      console.error('[socket] Connection check failed:', err.message);
      next(new Error('Could not connect. Please try again.'));
    }
  });

  io.on('connection', (socket) => {
    if (!config.isProduction) {
      console.log(`[socket] ${socket.data.user.email} connected (rooms: ${[...socket.rooms].slice(1).join(', ')})`);
    }
  });

  return io;
}

// Sends an event to every open tab of one user. Never throws.
export function emitToUser(userId, event, data) {
  try {
    if (io) io.to(`user:${userId}`).emit(event, data);
  } catch (err) {
    console.error('[socket] emitToUser failed:', err.message);
  }
}

// Sends an event to everyone in a room, e.g. emitToRoom(`group:${groupId}`, 'chat:message', message). Never throws.
export function emitToRoom(room, event, data, memberIds) {
  try {
    if (!io) return;
    if (!memberIds) {
      io.to(room).emit(event, data);
      return;
    }
    const allowed = new Set(memberIds);
    const namespace = io.of('/');
    for (const id of namespace.adapter.rooms.get(room) ?? []) {
      const socket = namespace.sockets.get(id);
      if (allowed.has(socket?.data.user?.id)) socket.emit(event, data);
    }
  } catch (err) {
    console.error('[socket] emitToRoom failed:', err.message);
  }
}

// Sends an event to all connected clients. Never throws.
export function emitToAll(event, data) {
  try {
    if (io) io.emit(event, data);
  } catch (err) {
    console.error('[socket] emitToAll failed:', err.message);
  }
}

/* Closes the open connections of a user, e.g. after their password was changed or reset,
 * so a stolen login token cannot keep receiving live messages. Never throws.
 * exceptToken: connections made with this token stay open (the tab that changed the password). */
export async function disconnectUser(userId, { exceptToken = null } = {}) {
  try {
    if (!io) return;
    const sockets = await io.in(`user:${userId}`).fetchSockets();
    for (const socket of sockets) {
      if (exceptToken && socket.handshake.auth?.token === exceptToken) continue;
      socket.disconnect(true);
    }
  } catch (err) {
    console.error('[socket] disconnectUser failed:', err.message);
  }
}

/* Re-computes the chat rooms of a user's open connections.
 * Call it after group membership changes (student moved, supervisor/examiner assigned or removed)
 * so live chat follows the new membership without logging out. Never throws. */
export async function refreshUserRooms(userId) {
  try {
    if (!io) return;
    const sockets = await io.in(`user:${userId}`).fetchSockets();
    if (sockets.length === 0) return;

    const user = await loadUserContext(userId);
    const newRooms = user ? await getChatRooms(user) : [];
    let staffChanged = false;

    for (const socket of sockets) {
      const currentRooms = Array.isArray(socket.rooms) ? [...socket.rooms] : [...(socket.rooms || [])];
      staffChanged ||= currentRooms.some((room) => room.startsWith('staff:') && !newRooms.includes(room))
        || newRooms.some((room) => room.startsWith('staff:') && !currentRooms.includes(room));
      for (const room of currentRooms) {
        if (/^(group|students|staff):/.test(room) && !newRooms.includes(room)) await socket.leave(room);
      }
      if (user) {
        await socket.join(newRooms.filter((room) => !currentRooms.includes(room)));
        socket.data.user = user;
      } else {
        socket.disconnect(true); // the account was deactivated or deleted
      }
    }
    if (user && staffChanged) {
      emitToUser(userId, 'chat:channels-changed');
      await emitNotificationSync(userId);
    }
  } catch (err) {
    console.error('[socket] refreshUserRooms failed:', err.message);
  }
}
