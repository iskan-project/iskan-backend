export const actions = ['APPROVE', 'BULK_APPROVE', 'REJECT', 'HIDE'] as const;
export type Action = (typeof actions)[number];

export interface AuditEvent {
  id: string;
  adminId: string;
  listingId: string;
  action: string;
  previousStatus: string;
  newStatus: string;
  reason: string | null;
  createdAt: Date;
}

// Copy only human-readable review notes. Discard the whole note on a
// credential marker, long opaque value, URL, email or control character.
export function auditReason(action: Action, reason?: string): string | null {
  if (action !== 'REJECT' || !reason) return null;
  const note = reason.normalize('NFKC').trim();
  const marker =
    /password|passwd|secret|token|bearer|authorization|cookie|api[\s_-]*key|كلمة\s*(ال)?(مرور|سر)|رمز\s*(ال)?(دخول|تحقق)|توكن/i;
  if (
    marker.test(note) ||
    /[@:=/\\]|\p{C}|[\w-]{16,}|\d{6,}/u.test(note) ||
    note.length > 1000
  )
    return '[REDACTED]';
  return note || null;
}
