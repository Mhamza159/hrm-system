/**
 * @file socket.service.js
 * @description Centralized Socket.io Hub, JWT Authentication & Multi-Room Event Dispatcher (Module M8 / Slice 8.1).
 * 
 * ARCHITECTURAL DESIGN & SECURITY INVARIANTS:
 * 1. Token-Based Handshake Authorization: Every websocket connection undergoes JWT verification
 *    in the io.use() middleware before admission. Connections without a valid access token are rejected.
 * 2. Automatic Isolated Room Partitions:
 *    - `user:${userId}`: Private channel for personal operational alerts (leave approvals, payslips, profile updates).
 *    - `dept:${departmentId}`: Scoped team channel for departmental broadcasts.
 *    - `company:broadcast`: All-company global room for executive and statutory announcements.
 * 3. Graceful In-Memory State: If Socket.io is not initialized (e.g. during specific standalone unit test
 *    runs), emitter helpers log warnings gracefully rather than terminating the process with unhandled rejections.
 */

import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Employee } from '../models/employee.model.js';
import { Conversation } from '../models/conversation.model.js';
import { User } from '../models/user.model.js';

let ioInstance = null;
// Active online users tracking map: userId -> Set of socket IDs
const activeUserSockets = new Map();

/**
 * Initialize Socket.io Server bound to the underlying Node HTTP Server
 * @param {import('http').Server} httpServer - Node HTTP server instance
 * @returns {Server} Initialized Socket.io instance
 */
export const initSocketIO = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          !env.CLIENT_URL ||
          env.CLIENT_URL === '*' ||
          origin === env.CLIENT_URL ||
          origin.endsWith('.vercel.app') ||
          origin.includes('localhost')
        ) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
      methods: ['GET', 'POST']
    },
    transports: ['websocket', 'polling'],
    pingTimeout: 30000,
    pingInterval: 15000
  });

  // 1. Socket.io Handshake Authentication Middleware
  ioInstance.use((socket, next) => {
    try {
      // Extract bearer token from socket handshake auth object or authorization headers
      const rawToken =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!rawToken) {
        return next(new Error('Authentication token required for websocket connection'));
      }

      // Verify JWT signature and token expiration
      const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET);
      
      // Attach verified user payload to the socket session
      socket.data.user = {
        userId: decoded.userId || decoded.id,
        email: decoded.email,
        roles: decoded.roles || [],
        departmentId: decoded.departmentId || null
      };

      next();
    } catch (error) {
      console.warn(`[Socket.io] Rejected unauthorized connection attempt: ${error.message}`);
      next(new Error('Invalid or expired socket credentials'));
    }
  });

  // 2. Client Connection & Automatic Room Binding
  ioInstance.on('connection', async (socket) => {
    const { userId, departmentId } = socket.data.user;

    // Track active presence
    if (userId) {
      const userKey = String(userId);
      if (!activeUserSockets.has(userKey)) {
        activeUserSockets.set(userKey, new Set());
        // Broadcast online status on first connection
        ioInstance.emit('chat:presence', { userId: userKey, status: 'online' });
      }
      activeUserSockets.get(userKey).add(socket.id);
    }

    // Join isolated personal room for 1-to-1 alert delivery
    const userRoom = `user:${userId}`;
    socket.join(userRoom);

    // Join company-wide broadcast room for organization notices
    socket.join('company:broadcast');

    // Join departmental room if user is associated with a department
    if (departmentId) {
      socket.join(`dept:${departmentId}`);
    } else if (userId) {
      try {
        const emp = await Employee.findOne({ userId }).select('departmentId').lean();
        if (emp?.departmentId) {
          socket.data.user.departmentId = emp.departmentId.toString();
          socket.join(`dept:${emp.departmentId.toString()}`);
        }
      } catch {
        // Silently continue if employee record lookup fails
      }
    }

    // Chat room join: participants only (the room carries typing events; messages go to user rooms)
    socket.on('chat:join', async (conversationId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!conversationId || typeof conversationId !== 'string' || !/^[0-9a-fA-F]{24}$/.test(conversationId)) {
        return reply({ ok: false });
      }
      try {
        const conv = await Conversation.findById(conversationId).select('participants').lean();
        const isMember = conv?.participants?.some(
          (p) => p.toString() === String(socket.data.user.userId)
        );
        if (!isMember) return reply({ ok: false });
        socket.join(`conversation:${conversationId}`);
        reply({ ok: true });
      } catch (err) {
        console.warn(`[Socket.io] chat:join validation error: ${err.message}`);
        reply({ ok: false });
      }
    });

    // Presence snapshot so a freshly opened chat shows who is online right now
    socket.on('chat:presence_request', (ack) => {
      if (typeof ack === 'function') ack(getOnlineUserIds());
    });

    // Chat room leave event
    socket.on('chat:leave', (conversationId) => {
      if (conversationId) {
        socket.leave(`conversation:${conversationId}`);
      }
    });

    // Project & Team room subscription events
    socket.on('project:join', (projectId) => {
      if (projectId && typeof projectId === 'string') {
        socket.join(`project:${projectId}`);
      }
    });

    socket.on('project:leave', (projectId) => {
      if (projectId && typeof projectId === 'string') {
        socket.leave(`project:${projectId}`);
      }
    });

    socket.on('team:join', (teamId) => {
      if (teamId && typeof teamId === 'string') {
        socket.join(`team:${teamId}`);
      }
    });

    socket.on('team:leave', (teamId) => {
      if (teamId && typeof teamId === 'string') {
        socket.leave(`team:${teamId}`);
      }
    });

    // Real-time typing indicators with room membership enforcement
    socket.on('chat:typing', ({ conversationId, isTyping }) => {
      if (conversationId && socket.rooms.has(`conversation:${conversationId}`)) {
        socket.to(`conversation:${conversationId}`).emit('chat:typing', {
          conversationId,
          userId,
          isTyping: Boolean(isTyping)
        });
      }
    });

    socket.on('disconnect', (reason) => {
      if (userId) {
        const userKey = String(userId);
        const userSockets = activeUserSockets.get(userKey);
        if (userSockets) {
          userSockets.delete(socket.id);
          if (userSockets.size === 0) {
            activeUserSockets.delete(userKey);
            const lastSeen = new Date();
            ioInstance?.emit('chat:presence', {
              userId: userKey,
              status: 'offline',
              lastSeen
            });
            User.updateOne({ _id: userKey }, { $set: { lastSeenAt: lastSeen } }).catch((err) =>
              console.warn(`[Socket.io] lastSeenAt update failed: ${err.message}`)
            );
          }
        }
      }
      // Clean room cleanup is automatically handled by the Socket.io engine
    });
  });

  console.log('⚡ [Socket.io] Real-time websocket hub initialized successfully.');
  return ioInstance;
};

/**
 * Retrieve the active Socket.io instance safely
 * @returns {Server|null}
 */
export const getIO = () => {
  return ioInstance;
};

/**
 * Emit an event strictly to a specific user across all their open browser tabs/devices
 * @param {string|import('mongoose').Types.ObjectId} userId - Target recipient user ID
 * @param {string} event - Event name (e.g. 'notification:new')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToUser = (userId, event, data) => {
  if (!ioInstance) {
    return false;
  }
  const targetRoom = `user:${String(userId)}`;
  ioInstance.to(targetRoom).emit(event, data);
  return true;
};

/**
 * Emit a broadcast event strictly to members belonging to a department
 * @param {string|import('mongoose').Types.ObjectId} departmentId - Target department ID
 * @param {string} event - Event name (e.g. 'announcement:department')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToDepartment = (departmentId, event, data) => {
  if (!ioInstance || !departmentId) {
    return false;
  }
  const targetRoom = `dept:${String(departmentId)}`;
  ioInstance.to(targetRoom).emit(event, data);
  return true;
};

/**
 * Emit a company-wide announcement or emergency bulletin to all connected staff
 * @param {string} event - Event name (e.g. 'announcement:company')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToCompany = (event, data) => {
  if (!ioInstance) {
    return false;
  }
  ioInstance.to('company:broadcast').emit(event, data);
  return true;
};

/**
 * Emit an event strictly to participants connected to a conversation room
 * @param {string|import('mongoose').Types.ObjectId} conversationId - Target conversation ID
 * @param {string} event - Event name (e.g. 'chat:message')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToConversation = (conversationId, event, data) => {
  if (!ioInstance || !conversationId) {
    return false;
  }
  const targetRoom = `conversation:${String(conversationId)}`;
  ioInstance.to(targetRoom).emit(event, data);
  return true;
};

/**
 * Emit a project-scoped real-time event to all subscribers in the project room
 * @param {string|import('mongoose').Types.ObjectId} projectId - Target project ID
 * @param {string} event - Event name (e.g. 'project:activity', 'task:status_changed')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToProject = (projectId, event, data) => {
  if (!ioInstance || !projectId) {
    return false;
  }
  const targetRoom = `project:${String(projectId)}`;
  ioInstance.to(targetRoom).emit(event, data);
  return true;
};

/**
 * Emit a squad/team-scoped real-time event to all subscribers in the team room
 * @param {string|import('mongoose').Types.ObjectId} teamId - Target team ID
 * @param {string} event - Event name (e.g. 'team:activity')
 * @param {Object} data - Payload data
 * @returns {boolean} Whether emission was dispatched
 */
export const emitToTeam = (teamId, event, data) => {
  if (!ioInstance || !teamId) {
    return false;
  }
  const targetRoom = `team:${String(teamId)}`;
  ioInstance.to(targetRoom).emit(event, data);
  return true;
};

/**
 * Check if a specific user is currently connected via Socket.io
 * @param {string} userId - User ID to check
 * @returns {boolean}
 */
export const isUserOnline = (userId) => {
  return activeUserSockets.has(String(userId));
};

/**
 * Get set of all currently online user IDs
 * @returns {string[]}
 */
export const getOnlineUserIds = () => {
  return Array.from(activeUserSockets.keys());
};

/**
 * Broadcast real-time cache invalidation signal to clients (Phase 41)
 * Triggers automatic background query refetching in active RTK Query sessions
 * @param {string|string[]} tags - RTK Query tag or array of tags (e.g. ['Attendance', 'Leave'])
 * @param {Object} [scope={}] - Target scope: { userId, departmentId, company }
 * @returns {boolean} Whether emission was dispatched
 */
export const broadcastCacheInvalidation = (tags, { userId, departmentId, company = true } = {}) => {
  if (!ioInstance) {
    return false;
  }
  const tagList = Array.isArray(tags) ? tags : [tags];
  const payload = {
    event: 'cache:invalidate',
    tags: tagList,
    timestamp: Date.now()
  };

  if (userId) {
    ioInstance.to(`user:${String(userId)}`).emit('cache:invalidate', payload);
  } else if (departmentId) {
    ioInstance.to(`dept:${String(departmentId)}`).emit('cache:invalidate', payload);
  } else if (company) {
    ioInstance.to('company:broadcast').emit('cache:invalidate', payload);
  }
  return true;
};


