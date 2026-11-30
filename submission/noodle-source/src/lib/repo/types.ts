import type { Content, GenerateOptions, ModeId } from '../../../shared/types'
import type { Outfit } from '../cosmeticData'
import type { IngredientId, Profile } from '../progress'

export interface StudySet {
  id: string
  title: string
  notes: string
  instructions: string | null
  /** The course or field this set belongs to. Only sets with the same subject can be fused. */
  subject: string | null
  createdAt: string
  updatedAt: string
}

export interface Generation<M extends ModeId = ModeId> {
  id: string
  setId: string
  mode: M
  options: GenerateOptions
  content: Content<M>
  progress: Record<string, unknown>
  createdAt: string
}

export interface LeaderRow {
  displayName: string
  xp: number
  currentStreak: number
  isYou: boolean
  /** Place among you and your friends, starting at 1. */
  rank: number
}

/** friend: accepted. incoming: they asked you. outgoing: you asked them. */
export type FriendStatus = 'friend' | 'incoming' | 'outgoing'

export interface Friend {
  id: string
  displayName: string
  xp: number
  currentStreak: number
  status: FriendStatus
}

/** A username search result. `relation` is what already exists between you and them. */
export interface NoodlerHit {
  id: string
  displayName: string
  xp: number
  relation: FriendStatus | 'none'
}

/** A study group you are in. `code` is what you share to let others join. */
export interface StudyGroup {
  id: string
  name: string
  code: string
  memberCount: number
  isOwner: boolean
  ownerName: string | null
}

export interface GroupMember {
  userId: string
  displayName: string
  xp: number
  currentStreak: number
  isYou: boolean
  rank: number
}

/** week: XP from the last 7 days. all: lifetime XP. */
export type GroupPeriod = 'week' | 'all'

/** A friend of yours who could be invited to a group, and whether you already did. */
export interface InviteCandidate {
  id: string
  displayName: string
  invited: boolean
}

/** A friend's invitation to join a group, waiting for your answer. */
export interface GroupInvite {
  groupId: string
  groupName: string
  inviterName: string | null
  memberCount: number
}

export type ProfilePatch = Partial<Pick<Profile, 'displayName' | 'dailyGoal' | 'interests'>>

export interface Account {
  kind: 'local' | 'supabase'
  email: string | null
  isAnonymous: boolean
  hasGoogleIdentity: boolean
  usernameChosen: boolean
}

/** What a gift or code handed out: the updated profile, and the ids of the items that were added. */
export interface GiftResult {
  profile: Profile
  granted: string[]
}

/** Numbers shown on the home and landing pages. */
export interface SiteStats {
  /** Total Auth accounts: anonymous guests and signed-in users combined, once per user id. */
  users: number
  interested: number
  /** Whether this player has already pressed the interested button. */
  youInterested: boolean
}

export interface Repo {
  readonly kind: 'local' | 'supabase'
  account(): Promise<Account>
  getProfile(): Promise<Profile>
  updateProfile(patch: ProfilePatch): Promise<Profile>
  awardXp(amount: number, source: string, date: string, setId?: string): Promise<Profile>
  /** Spend XP on a bowl ingredient. Rejects when it is owned already or costs too much. */
  buyIngredient(id: IngredientId): Promise<Profile>
  /** Spend XP on an avatar item or wallpaper. Rejects when it is owned, locked or costs too much. */
  buyCosmetic(id: string): Promise<Profile>
  /** Change what the avatar wears. Rejects items that are not owned. */
  setOutfit(outfit: Outfit): Promise<Profile>
  /** Redeem a code for free cosmetics. Rejects a wrong or already used code, and guests, who must sign in with Google first. */
  redeemCode(code: string): Promise<GiftResult>
  /** Hands over the Google sign-up gift the first time it is called on a signed-in account. Gives nothing after that. */
  claimSignupGift(): Promise<GiftResult>
  /** The public counters, or null when there is no cloud to count in. */
  siteStats(): Promise<SiteStats | null>
  /** Press the interested button. Only counts once per player. */
  expressInterest(): Promise<SiteStats>
  /** Record this player's device and session network to deduplicate guest noodlers. */
  noteDevice(): Promise<void>
  /** XP per local date for the last `days` days. */
  activity(days: number): Promise<Record<string, number>>
  listSets(): Promise<StudySet[]>
  getSet(id: string): Promise<StudySet | null>
  createSet(input: { title: string; notes: string; instructions?: string; subject?: string }): Promise<StudySet>
  /** Empty text clears the subject. */
  setSubject(id: string, subject: string): Promise<StudySet>
  appendNotes(id: string, extra: string): Promise<StudySet>
  deleteSet(id: string): Promise<void>
  /** Latest generation per mode for a set. */
  listGenerations(setId: string): Promise<Generation[]>
  saveGeneration<M extends ModeId>(setId: string, mode: M, options: GenerateOptions, content: Content<M>): Promise<Generation<M>>
  saveProgress(generationId: string, progress: Record<string, unknown>): Promise<void>
  /** You and your friends, ranked by XP, or null when there is no cloud. */
  leaderboard(): Promise<LeaderRow[] | null>
  /** Friends, requests you received and requests you sent. Empty for guests. */
  friends(): Promise<Friend[]>
  /** Usernames starting with `query` (two letters or more). Rejects guests, who must sign in with Google first. */
  searchNoodlers(query: string): Promise<NoodlerHit[]>
  /** Ask someone to be friends. Becomes 'friends' straight away if they had already asked you. */
  requestFriend(id: string): Promise<'requested' | 'friends'>
  /** Accept or decline a request you received. */
  respondFriend(id: string, accept: boolean): Promise<void>
  /** Remove a friend, or cancel a request you sent. */
  removeFriend(id: string): Promise<void>
  /** The study groups you are in. Empty for guests. */
  groups(): Promise<StudyGroup[]>
  /** Make a group. You are its first member and the one who runs it. */
  createGroup(name: string): Promise<StudyGroup>
  /** Join with a code someone shared. Resolves with the group's id. */
  joinGroup(code: string): Promise<string>
  /** Leave. The person who runs it hands it to the next member, or it closes when you were the last. */
  leaveGroup(id: string): Promise<void>
  /** Only for the person who runs the group. */
  deleteGroup(id: string): Promise<void>
  /** Only for the person who runs the group. */
  removeGroupMember(groupId: string, userId: string): Promise<void>
  /** Members of one group, ranked by XP for the period. */
  groupLeaderboard(id: string, period: GroupPeriod): Promise<GroupMember[]>
  /** Your friends who are not in the group yet. Only for members. */
  inviteCandidates(groupId: string): Promise<InviteCandidate[]>
  /** Invite a friend to a group you are in. They have to accept. */
  inviteToGroup(groupId: string, userId: string): Promise<void>
  /** Group invitations waiting for your answer. Empty for guests. */
  groupInvites(): Promise<GroupInvite[]>
  respondGroupInvite(groupId: string, accept: boolean): Promise<void>
}
