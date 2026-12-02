import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getToken } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';
import { IS_DEMO } from '../config/demo.js';

const SocketContext = createContext({ socket: null, connected: false });

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const userId = user?.id;

  // Connect when a user logs in; disconnect on logout or when another user logs in
  useEffect(() => {
    const token = getToken();
    if (!userId || !token || IS_DEMO) return; // the demo has no server to connect to

    // Same address as the website; Vite forwards /socket.io to the backend in development.
    // `auth` is a function so every reconnect sends the newest saved token.
    const newSocket = io({ path: '/socket.io', auth: (send) => send({ token: getToken() }) });
    newSocket.on('connect', () => setConnected(true));
    newSocket.on('disconnect', () => setConnected(false));
    newSocket.on('connect_error', (err) => {
      console.warn('Real-time connection failed:', err.message);
    });
    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [userId]);

  return (
    <SocketContext.Provider value={{ socket, connected }}>{children}</SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext).socket;
}

export function useSocketStatus() {
  return useContext(SocketContext).connected;
}

export function useSocketEvent(event, handler) {
  const socket = useSocket();
  const handlerRef = useRef(handler);

  // Always remember the newest handler function
  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!socket || !event) return;
    const listener = (...args) => handlerRef.current?.(...args);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [socket, event]);
}
