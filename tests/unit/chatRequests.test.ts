import { describe, expect, it } from 'vitest';
import {
  canDeleteMessageForEveryone,
  canMessageUser,
  MESSAGE_DELETE_FOR_EVERYONE_LIMIT_MS,
  validateChatAttachment,
  validateChatRequestCancel,
  validateChatRequestResponse,
  validateChatRequestSend,
} from '@/services/communicationService';

describe('Chat Request Workflow & Authorization', () => {
  const userA = 'user-a';
  const userB = 'user-b';
  const userC = 'user-c';

  it('allows User A to send a chat request to User B and prevents duplicates', () => {
    expect(
      validateChatRequestSend({
        senderUid: userA,
        recipientUid: userB,
        existingOutgoingStatus: null,
        existingIncomingStatus: null,
      }).allowed
    ).toBe(true);

    // Self-request rejected
    expect(
      validateChatRequestSend({
        senderUid: userA,
        recipientUid: userA,
      }).allowed
    ).toBe(false);

    // Duplicate pending request rejected
    const dup = validateChatRequestSend({
      senderUid: userA,
      recipientUid: userB,
      existingOutgoingStatus: 'pending',
    });
    expect(dup.allowed).toBe(false);
    expect(dup.reason).toContain('already pending');

    // Reverse pending request (B already requested A) rejected
    const reverse = validateChatRequestSend({
      senderUid: userA,
      recipientUid: userB,
      existingOutgoingStatus: null,
      existingIncomingStatus: 'pending',
    });
    expect(reverse.allowed).toBe(false);
    expect(reverse.reason).toContain('already sent you');

    // Already accepted request rejected
    expect(
      validateChatRequestSend({
        senderUid: userA,
        recipientUid: userB,
        existingOutgoingStatus: 'accepted',
      }).allowed
    ).toBe(false);
  });

  it('allows User A to re-send after canceled, declined, or legacy rejected status', () => {
    for (const status of ['canceled', 'declined', 'rejected'] as const) {
      expect(
        validateChatRequestSend({
          senderUid: userA,
          recipientUid: userB,
          existingOutgoingStatus: status,
        }).allowed
      ).toBe(true);
    }
  });

  it('allows only sender to cancel while pending and rejects non-pending or unauthorized cancellations', () => {
    // Sender can cancel pending
    expect(
      validateChatRequestCancel({
        callerUid: userA,
        fromUid: userA,
        currentStatus: 'pending',
      }).allowed
    ).toBe(true);

    // Recipient or third party cannot cancel
    expect(
      validateChatRequestCancel({
        callerUid: userB,
        fromUid: userA,
        currentStatus: 'pending',
      }).allowed
    ).toBe(false);

    expect(
      validateChatRequestCancel({
        callerUid: userC,
        fromUid: userA,
        currentStatus: 'pending',
      }).allowed
    ).toBe(false);

    // Cannot cancel after accepted, declined, or already canceled
    for (const status of ['accepted', 'declined', 'canceled'] as const) {
      expect(
        validateChatRequestCancel({
          callerUid: userA,
          fromUid: userA,
          currentStatus: status,
        }).allowed
      ).toBe(false);
    }
  });

  it('allows only recipient to accept/decline while pending and handles simultaneous cancellation', () => {
    // Recipient can respond while pending
    expect(
      validateChatRequestResponse({
        callerUid: userB,
        toUid: userB,
        currentStatus: 'pending',
      }).allowed
    ).toBe(true);

    // Sender or third party cannot accept/decline
    expect(
      validateChatRequestResponse({
        callerUid: userA,
        toUid: userB,
        currentStatus: 'pending',
      }).allowed
    ).toBe(false);

    expect(
      validateChatRequestResponse({
        callerUid: userC,
        toUid: userB,
        currentStatus: 'pending',
      }).allowed
    ).toBe(false);

    // Simultaneous cancellation by sender prevents acceptance/decline
    const afterCancel = validateChatRequestResponse({
      callerUid: userB,
      toUid: userB,
      currentStatus: 'canceled',
    });
    expect(afterCancel.allowed).toBe(false);
    expect(afterCancel.reason).toContain('canceled');

    // Already accepted/declined cannot be responded to again
    for (const status of ['accepted', 'declined'] as const) {
      expect(
        validateChatRequestResponse({
          callerUid: userB,
          toUid: userB,
          currentStatus: status,
        }).allowed
      ).toBe(false);
    }
  });

  it('grants direct messaging permission once chat request is accepted', () => {
    const sender = { uid: userA, schoolId: 's1', blockedUserIds: [], connectionIds: [] };
    const recipient = {
      uid: userB,
      schoolId: 's2',
      messagingPrivacy: 'school' as const,
      blockedUserIds: [],
      connectionIds: [],
    };

    expect(canMessageUser(sender, recipient, false).allowed).toBe(false);
    expect(canMessageUser(sender, recipient, true).allowed).toBe(true);

    // Blocking overrides accepted connection
    expect(
      canMessageUser({ ...sender, blockedUserIds: [userB] }, recipient, true).allowed
    ).toBe(false);
    expect(
      canMessageUser(sender, { ...recipient, blockedUserIds: [userA] }, true).allowed
    ).toBe(false);
  });

  it('enforces ownership and 15-minute window for delete-for-everyone', () => {
    const now = 1_700_000_000_000;
    expect(
      canDeleteMessageForEveryone({
        senderId: userA,
        callerUid: userA,
        createdAtMs: now - 5 * 60 * 1000,
        nowMs: now,
      }).allowed
    ).toBe(true);

    // Non-owner rejected
    expect(
      canDeleteMessageForEveryone({
        senderId: userA,
        callerUid: userB,
        createdAtMs: now - 1000,
        nowMs: now,
      }).allowed
    ).toBe(false);

    // Expired (> 15 min) rejected
    expect(
      canDeleteMessageForEveryone({
        senderId: userA,
        callerUid: userA,
        createdAtMs: now - (MESSAGE_DELETE_FOR_EVERYONE_LIMIT_MS + 1000),
        nowMs: now,
      }).allowed
    ).toBe(false);
  });

  it('validates chat attachment MIME types and 15 MB size limit', () => {
    const validPdf = new File(['hello'], 'notes.pdf', { type: 'application/pdf' });
    expect(validateChatAttachment(validPdf).allowed).toBe(true);

    const badExe = new File(['MZ'], 'virus.exe', { type: 'application/x-msdownload' });
    expect(validateChatAttachment(badExe).allowed).toBe(false);

    const oversized = { size: 16 * 1024 * 1024, type: 'image/png' } as File;
    expect(validateChatAttachment(oversized).allowed).toBe(false);
  });
});
