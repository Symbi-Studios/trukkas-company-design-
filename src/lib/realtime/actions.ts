'use server';

import { apiFetch } from '../api/server';
import type { ApiResult } from '../../types/api';

// The browser holds no token, so it cannot open a socket by itself.
// The Next.js server asks the backend for a ticket (valid 60 seconds, works once) and the browser connects with it:
//   io(SOCKET_URL, { auth: { ticket } })
// Ask for a new ticket on every (re)connect. Needs the backend endpoint in entry 28 of the Hamid file.

export interface SocketTicket {
  ticket: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export async function getSocketTicketAction(): Promise<ApiResult<SocketTicket>> {
  return apiFetch<SocketTicket>('/auth/ws-ticket', { method: 'POST' });
}
