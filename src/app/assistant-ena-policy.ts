import { doc, getDocFromServer } from 'firebase/firestore'
import type { ActorContext } from '../db/types'
import { firestore } from '../lib/firebase'

export type OwnerMembershipSnapshot = { uid?: unknown; salonId?: unknown; role?: unknown; status?: unknown }

/** Local context is only a hint; a server-read membership is the authority for each ENA request. */
export function assertEnaOwnerActor(actor: ActorContext, authenticatedUid: string | null | undefined): void {
  if (!authenticatedUid || authenticatedUid !== actor.actorId || !actor.salonId.trim() || !actor.deviceId.trim()) {
    throw new Error('ENA không xác minh được tài khoản Owner của phiên hiện tại. Vui lòng đăng nhập lại.')
  }
}

export function isValidEnaOwnerMembership(actor: ActorContext, authenticatedUid: string, membership: OwnerMembershipSnapshot | undefined): boolean {
  return Boolean(
    membership &&
    membership.uid === authenticatedUid &&
    authenticatedUid === actor.actorId &&
    membership.salonId === actor.salonId &&
    membership.role === 'owner' &&
    membership.status === 'active',
  )
}

/** Fail closed: do not answer or execute ENA commands if a fresh server membership read fails. */
export async function verifyEnaOwnerMembership(actor: ActorContext, authenticatedUid: string | null | undefined): Promise<void> {
  assertEnaOwnerActor(actor, authenticatedUid)
  if (!firestore) throw new Error('ENA tạm khóa vì chưa kết nối được Firebase để xác minh quyền Owner.')
  try {
    const snapshot = await getDocFromServer(doc(firestore, 'memberships', actor.actorId))
    if (!snapshot.exists() || !isValidEnaOwnerMembership(actor, actor.actorId, snapshot.data())) {
      throw new Error('Membership Owner không còn hợp lệ hoặc không thuộc salon hiện tại. ENA đã chặn yêu cầu này.')
    }
  } catch (cause) {
    if (cause instanceof Error && /Membership Owner/.test(cause.message)) throw cause
    throw new Error('ENA tạm khóa vì không xác minh được membership từ máy chủ. Hãy kiểm tra mạng và thử lại; ENA không xử lý yêu cầu khi chưa xác minh quyền.')
  }
}
