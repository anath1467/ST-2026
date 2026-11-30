import type { SupabaseClient } from '@supabase/supabase-js'
import { mendSymbols } from '../../../shared/sanitize'
import type { Content, GenerateOptions, ModeId } from '../../../shared/types'
import { cleanOutfit, COSMETICS, type Outfit } from '../cosmeticData'
import { deviceTraits } from '../guestDevice'
import { addDays, localDate, type IngredientId, type Profile } from '../progress'
import type { Account, Friend, Generation, GiftResult, GroupInvite, GroupMember, GroupPeriod, InviteCandidate, LeaderRow, NoodlerHit, ProfilePatch, Repo, SiteStats, StudyGroup, StudySet } from './types'

type Row = Record<string, any>

/** Accounts holding 'all-cosmetics' own every item in the catalogue, whether or not the database has granted the newest rows yet. */
const toProfile = (r: Row, ownsEverything = false): Profile => ({
  id: r.id,
  displayName: r.display_name,
  xp: r.xp,
  dailyGoal: r.daily_goal,
  currentStreak: r.current_streak,
  longestStreak: r.longest_streak,
  lastStudyDate: r.last_study_date,
  goalDays: r.goal_days,
  cramsCompleted: r.crams_completed,
  interests: r.interests ?? [],
  spentXp: r.spent_xp ?? 0,
  ownedIngredients: r.owned_ingredients ?? [],
  ownedCosmetics: ownsEverything ? [...new Set<string>([...(r.owned_cosmetics ?? []), ...COSMETICS.map((c) => c.id)])] : (r.owned_cosmetics ?? []),
  outfit: cleanOutfit(r.avatar_outfit),
})

const toGroup = (r: Row): StudyGroup => ({
  id: r.group_id,
  name: r.name,
  code: r.code,
  memberCount: r.member_count ?? 1,
  isOwner: r.is_owner === true,
  ownerName: r.owner_name ?? null,
})

const toGift = (r: Row, ownsEverything: boolean): GiftResult => ({ profile: toProfile(r.profile, ownsEverything), granted: Array.isArray(r.granted) ? r.granted : [] })

const toStats = (r: Row): SiteStats => ({ users: Number(r.users) || 0, interested: Number(r.interested) || 0, youInterested: r.you_interested === true })

const toSet = (r: Row): StudySet => ({
  id: r.id,
  title: r.title,
  // Notes saved before symbol-font characters were mended on upload still hold them, and they draw as boxes.
  notes: mendSymbols(r.notes),
  instructions: r.instructions,
  subject: r.subject ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const toGeneration = (r: Row): Generation => ({
  id: r.id,
  setId: r.set_id,
  mode: r.mode,
  options: r.options ?? {},
  content: r.content,
  progress: r.progress ?? {},
  createdAt: r.created_at,
})

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

function checkOne<T>(result: { data: T | null; error: { message: string } | null }): T {
  const data = check(result)
  if (data === null) throw new Error('Expected a row but got none.')
  return data
}

export class SupabaseRepo implements Repo {
  readonly kind = 'supabase' as const
  private ownsEverything = false

  constructor(
    private db: SupabaseClient,
    private userId: string,
  ) {}

  private profileOf(row: Row) {
    return toProfile(row, this.ownsEverything)
  }

  async account(): Promise<Account> {
    const { data } = await this.db.auth.getUser()
    const user = data.user
    return {
      kind: 'supabase',
      email: user?.email ?? null,
      isAnonymous: user?.is_anonymous ?? true,
      hasGoogleIdentity: user?.identities?.some((identity) => identity.provider === 'google')
        || user?.app_metadata?.providers?.includes('google')
        || user?.app_metadata?.provider === 'google'
        || false,
      usernameChosen: user?.user_metadata?.noodle_username_chosen === true,
    }
  }

  async getProfile() {
    const [result, owner] = await Promise.all([
      this.db.from('profiles').select('*').eq('id', this.userId).maybeSingle(),
      Promise.resolve(this.db.from('feature_access').select('feature').eq('feature', 'all-cosmetics').limit(1)).then(({ data, error }) => !error && !!data?.length, () => false),
    ])
    this.ownsEverything = owner
    const row = check(result)
    if (row) return this.profileOf(row)
    // The signup trigger normally creates this row; cover projects where it was skipped.
    return this.profileOf(checkOne(await this.db.from('profiles').insert({ id: this.userId }).select().single()))
  }

  async updateProfile(patch: ProfilePatch) {
    const update: Row = {}
    if (patch.displayName !== undefined) update.display_name = patch.displayName
    if (patch.dailyGoal !== undefined) update.daily_goal = patch.dailyGoal
    if (patch.interests !== undefined) update.interests = patch.interests
    return this.profileOf(checkOne(await this.db.from('profiles').update(update).eq('id', this.userId).select().single()))
  }

  async awardXp(amount: number, source: string, date: string, setId?: string) {
    const row = check(
      await this.db.rpc('award_xp', { p_amount: amount, p_source: source, p_local_date: date, p_set_id: setId ?? null }),
    )
    return this.profileOf(row as Row)
  }

  async buyIngredient(id: IngredientId) {
    return this.profileOf(check(await this.db.rpc('buy_ingredient', { p_id: id })) as Row)
  }

  async buyCosmetic(id: string) {
    return this.profileOf(check(await this.db.rpc('buy_cosmetic', { p_id: id })) as Row)
  }

  async setOutfit(outfit: Outfit) {
    return this.profileOf(check(await this.db.rpc('set_outfit', { p_outfit: outfit })) as Row)
  }

  async redeemCode(code: string) {
    return toGift(check(await this.db.rpc('redeem_code', { p_code: code })) as Row, this.ownsEverything)
  }

  async claimSignupGift() {
    return toGift(check(await this.db.rpc('claim_signup_gift')) as Row, this.ownsEverything)
  }

  async siteStats() {
    return toStats(check(await this.db.rpc('site_stats')) as Row)
  }

  async expressInterest() {
    return toStats(check(await this.db.rpc('express_interest')) as Row)
  }

  async noteDevice() {
    check(await this.db.rpc('note_device', { p_traits: deviceTraits() }))
  }

  async activity(days: number) {
    const today = localDate()
    const since = addDays(today, -(days - 1))
    const rows = check(await this.db.from('xp_events').select('amount, local_date').gte('local_date', since)) as Row[]
    const out: Record<string, number> = {}
    for (let i = days - 1; i >= 0; i--) out[addDays(today, -i)] = 0
    for (const r of rows) out[r.local_date] = (out[r.local_date] ?? 0) + r.amount
    return out
  }

  async listSets() {
    return (check(await this.db.from('study_sets').select('*').order('updated_at', { ascending: false })) as Row[]).map(toSet)
  }

  async getSet(id: string) {
    const row = check(await this.db.from('study_sets').select('*').eq('id', id).maybeSingle())
    return row ? toSet(row) : null
  }

  async createSet(input: { title: string; notes: string; instructions?: string; subject?: string }) {
    // The subject column only exists once its migration has run, so it is only sent when there is one.
    const subject = input.subject?.trim()
    return toSet(
      checkOne(await this.db.from('study_sets').insert({ title: input.title, notes: input.notes, instructions: input.instructions ?? null, ...(subject ? { subject } : {}) }).select().single()),
    )
  }

  async setSubject(id: string, subject: string) {
    return toSet(checkOne(await this.db.from('study_sets').update({ subject: subject.trim() || null }).eq('id', id).select().single()))
  }

  async appendNotes(id: string, extra: string) {
    return toSet(checkOne(await this.db.rpc('append_study_notes', { p_id: id, p_extra: extra }).single()))
  }

  async deleteSet(id: string) {
    check(await this.db.from('study_sets').delete().eq('id', id))
  }

  async listGenerations(setId: string) {
    const rows = check(await this.db.from('generations').select('*').eq('set_id', setId).order('created_at', { ascending: false })) as Row[]
    const latest = new Map<string, Generation>()
    for (const r of rows) if (!latest.has(r.mode)) latest.set(r.mode, toGeneration(r))
    return [...latest.values()]
  }

  async saveGeneration<M extends ModeId>(setId: string, mode: M, options: GenerateOptions, content: Content<M>) {
    const row = checkOne<Row>(await this.db.from('generations').insert({ set_id: setId, mode, options, content }).select().single())
    await this.db.from('study_sets').update({ updated_at: new Date().toISOString() }).eq('id', setId)
    return toGeneration(row) as Generation<M>
  }

  async saveProgress(generationId: string, progress: Record<string, unknown>) {
    check(await this.db.from('generations').update({ progress }).eq('id', generationId))
  }

  async leaderboard(): Promise<LeaderRow[]> {
    const rows = check(await this.db.rpc('get_leaderboard', { p_limit: 10 })) as Row[]
    return rows.map((r) => ({ displayName: r.display_name, xp: r.xp, currentStreak: r.current_streak, isYou: r.is_you, rank: r.rank }))
  }

  async friends(): Promise<Friend[]> {
    const rows = check(await this.db.rpc('list_friends')) as Row[]
    return rows.map((r) => ({ id: r.user_id, displayName: r.display_name, xp: r.xp, currentStreak: r.current_streak, status: r.status }))
  }

  async searchNoodlers(query: string): Promise<NoodlerHit[]> {
    const rows = check(await this.db.rpc('search_noodlers', { p_query: query })) as Row[]
    return rows.map((r) => ({ id: r.user_id, displayName: r.display_name, xp: r.xp, relation: r.relation }))
  }

  async requestFriend(id: string) {
    return check(await this.db.rpc('send_friend_request', { p_user: id })) as 'requested' | 'friends'
  }

  async respondFriend(id: string, accept: boolean) {
    check(await this.db.rpc('respond_friend_request', { p_from: id, p_accept: accept }))
  }

  async removeFriend(id: string) {
    check(await this.db.rpc('remove_friend', { p_user: id }))
  }

  async groups(): Promise<StudyGroup[]> {
    return (check(await this.db.rpc('list_groups')) as Row[]).map(toGroup)
  }

  async createGroup(name: string): Promise<StudyGroup> {
    const rows = check(await this.db.rpc('create_group', { p_name: name })) as Row[]
    return toGroup({ ...rows[0], is_owner: true, member_count: 1 })
  }

  async joinGroup(code: string) {
    return check(await this.db.rpc('join_group', { p_code: code })) as string
  }

  async leaveGroup(id: string) {
    check(await this.db.rpc('leave_group', { p_group: id }))
  }

  async deleteGroup(id: string) {
    check(await this.db.rpc('delete_group', { p_group: id }))
  }

  async removeGroupMember(groupId: string, userId: string) {
    check(await this.db.rpc('remove_group_member', { p_group: groupId, p_user: userId }))
  }

  async groupLeaderboard(id: string, period: GroupPeriod): Promise<GroupMember[]> {
    const rows = check(await this.db.rpc('group_leaderboard', { p_group: id, p_period: period, p_limit: 50 })) as Row[]
    return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, xp: r.xp, currentStreak: r.current_streak, isYou: r.is_you, rank: r.rank }))
  }

  async inviteCandidates(groupId: string): Promise<InviteCandidate[]> {
    const rows = check(await this.db.rpc('group_invite_candidates', { p_group: groupId })) as Row[]
    return rows.map((r) => ({ id: r.user_id, displayName: r.display_name, invited: r.invited === true }))
  }

  async inviteToGroup(groupId: string, userId: string) {
    check(await this.db.rpc('invite_to_group', { p_group: groupId, p_user: userId }))
  }

  async groupInvites(): Promise<GroupInvite[]> {
    const rows = check(await this.db.rpc('list_group_invites')) as Row[]
    return rows.map((r) => ({ groupId: r.group_id, groupName: r.group_name, inviterName: r.inviter_name ?? null, memberCount: r.member_count ?? 1 }))
  }

  async respondGroupInvite(groupId: string, accept: boolean) {
    check(await this.db.rpc('respond_group_invite', { p_group: groupId, p_accept: accept }))
  }
}
