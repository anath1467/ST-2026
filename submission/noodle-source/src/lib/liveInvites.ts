// Inviting friends straight into a lecture room or a Showdown (see 20261015000008_live_invites.sql). The friend sees
// the invitation in the app (components/LiveInvites.tsx) and joins with one tap.
import { supabase } from './supabase'

export interface LiveInvite {
  id: string
  kind: 'room' | 'showdown'
  title: string
  inviterName: string | null
  roomId: string | null
  code: string | null
  createdAt: string
}

function db() {
  if (!supabase) throw new Error('Inviting friends needs an online account.')
  return supabase
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(name, args)
  if (error) throw new Error(error.message || 'That did not work. Please try again.')
  return data as T
}

export type InviteTarget = { kind: 'room'; roomId: string } | { kind: 'showdown'; code: string; title: string }

export function inviteFriend(userId: string, target: InviteTarget): Promise<void> {
  return call('invite_friend_live', target.kind === 'room' ? { p_kind: 'room', p_user: userId, p_room: target.roomId } : { p_kind: 'showdown', p_user: userId, p_code: target.code, p_title: target.title })
}

/** Friends already invited to a room you host. */
export async function roomInvitedFriends(roomId: string): Promise<string[]> {
  const rows = await call<(string | { room_invited_friends: string })[]>('room_invited_friends', { p_room: roomId })
  return (rows ?? []).map((r) => (typeof r === 'string' ? r : r.room_invited_friends))
}

export async function listLiveInvites(): Promise<LiveInvite[]> {
  const rows = await call<{ id: string; kind: 'room' | 'showdown'; title: string; inviter_name: string | null; room_id: string | null; code: string | null; created_at: string }[]>('list_live_invites')
  return (rows ?? []).map((r) => ({ id: r.id, kind: r.kind, title: r.title, inviterName: r.inviter_name, roomId: r.room_id, code: r.code, createdAt: r.created_at }))
}

/** Joins the room the invitation is for and returns its id. */
export function acceptRoomInvite(inviteId: string, name: string, color: string): Promise<string> {
  return call('accept_room_invite', { p_invite: inviteId, p_name: name, p_color: color })
}

export function dismissLiveInvite(inviteId: string): Promise<void> {
  return call('dismiss_live_invite', { p_invite: inviteId })
}
