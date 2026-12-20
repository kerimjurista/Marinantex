import crypto from 'crypto';

export const OTP_TTL_SECONDS = 5 * 60;
export const PORTAL_OTP_TICKET_COOKIE = 'portal_otp_ticket';

const OTP_MAX_ATTEMPTS = 6;

type OtpRecord = {
  sessionId: string;
  email: string;
  code: string;
  expiresAt: number;
  attempts: number;
};

type OtpTicketPayload = {
  sid: string;
  em: string;
  exp: number;
  att: number;
  cks: string;
  sig: string;
};

export type VerifyOtpAttemptResult = {
  valid: boolean;
  reason: 'ok' | 'invalid' | 'expired' | 'attempts_exceeded';
  shouldClearTicket: boolean;
  nextTicketToken: string | null;
};

const otpStore = new Map<string, OtpRecord>();

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function getOtpSecret() {
  const secret =
    process.env.PORTAL_OTP_SECRET?.trim() ||
    process.env.PORTAL_SESSION_JWT_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (secret) {
    return secret;
  }

  if (isProduction()) {
    throw new Error('PORTAL_OTP_SECRET veya eşdeğer güvenli secret tanımlanmalıdır.');
  }

  return `otp-dev-${process.pid}`;
}

function secureCompare(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

function cleanupExpired(now: number) {
  for (const [sessionId, record] of otpStore.entries()) {
    if (record.expiresAt <= now) {
      otpStore.delete(sessionId);
    }
  }
}

function generateOtpCode() {
  const forced = process.env.PORTAL_OTP_FIXED_CODE?.trim();
  if (forced && /^\d{6}$/.test(forced)) {
    return forced;
  }

  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function signCodeSignature(input: {
  sessionId: string;
  email: string;
  expiresAt: number;
  code: string;
}) {
  const payload = `${input.sessionId}.${input.email}.${input.expiresAt}.${input.code}`;
  return crypto.createHmac('sha256', getOtpSecret()).update(payload).digest('base64url');
}

function signEnvelope(input: {
  sessionId: string;
  email: string;
  expiresAt: number;
  attempts: number;
  codeSignature: string;
}) {
  const payload = `${input.sessionId}.${input.email}.${input.expiresAt}.${input.attempts}.${input.codeSignature}`;
  return crypto.createHmac('sha256', getOtpSecret()).update(payload).digest('base64url');
}

function parseTicket(ticket: string | null) {
  if (!ticket) {
    return null;
  }

  try {
    const decoded = Buffer.from(ticket, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as Partial<OtpTicketPayload>;

    if (
      typeof parsed.sid !== 'string' ||
      typeof parsed.em !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.att !== 'number' ||
      typeof parsed.cks !== 'string' ||
      typeof parsed.sig !== 'string'
    ) {
      return null;
    }

    return {
      sessionId: parsed.sid,
      email: parsed.em,
      expiresAt: parsed.exp,
      attempts: parsed.att,
      codeSignature: parsed.cks,
      signature: parsed.sig,
    };
  } catch {
    return null;
  }
}

function encodeTicket(input: {
  sessionId: string;
  email: string;
  expiresAt: number;
  attempts: number;
  codeSignature: string;
}) {
  const signature = signEnvelope({
    sessionId: input.sessionId,
    email: input.email,
    expiresAt: input.expiresAt,
    attempts: input.attempts,
    codeSignature: input.codeSignature,
  });

  const payload: OtpTicketPayload = {
    sid: input.sessionId,
    em: input.email,
    exp: input.expiresAt,
    att: input.attempts,
    cks: input.codeSignature,
    sig: signature,
  };

  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function isTicketEnvelopeValid(input: {
  sessionId: string;
  email: string;
  expiresAt: number;
  attempts: number;
  codeSignature: string;
  signature: string;
}) {
  const expected = signEnvelope({
    sessionId: input.sessionId,
    email: input.email,
    expiresAt: input.expiresAt,
    attempts: input.attempts,
    codeSignature: input.codeSignature,
  });

  return secureCompare(input.signature, expected);
}

function updateMemoryAttempts(sessionId: string, attempts: number) {
  const record = otpStore.get(sessionId);
  if (!record) {
    return;
  }
  if (attempts >= OTP_MAX_ATTEMPTS || record.expiresAt <= Date.now()) {
    otpStore.delete(sessionId);
    return;
  }
  record.attempts = Math.max(record.attempts, attempts);
  otpStore.set(sessionId, record);
}

export function issueOtp(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const now = Date.now();
  cleanupExpired(now);

  const sessionId = crypto.randomUUID();
  const code = generateOtpCode();
  const expiresAt = now + OTP_TTL_SECONDS * 1000;

  otpStore.set(sessionId, {
    sessionId,
    email: normalizedEmail,
    code,
    expiresAt,
    attempts: 0,
  });

  return {
    sessionId,
    code,
    expiresAt,
  };
}

export function createOtpTicket(sessionId: string, code: string, email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;
  const codeSignature = signCodeSignature({
    sessionId,
    code,
    email: normalizedEmail,
    expiresAt,
  });

  return encodeTicket({
    sessionId,
    email: normalizedEmail,
    expiresAt,
    attempts: 0,
    codeSignature,
  });
}

export function verifyOtpAttempt(input: {
  sessionId: string;
  code: string;
  email: string;
  ticketToken: string | null;
}): VerifyOtpAttemptResult {
  const now = Date.now();
  cleanupExpired(now);

  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedCode = input.code.trim();
  const ticket = parseTicket(input.ticketToken);

  if (!ticket) {
    return {
      valid: false,
      reason: 'invalid',
      shouldClearTicket: true,
      nextTicketToken: null,
    };
  }

  if (
    !isTicketEnvelopeValid({
      sessionId: ticket.sessionId,
      email: ticket.email,
      expiresAt: ticket.expiresAt,
      attempts: ticket.attempts,
      codeSignature: ticket.codeSignature,
      signature: ticket.signature,
    })
  ) {
    return {
      valid: false,
      reason: 'invalid',
      shouldClearTicket: true,
      nextTicketToken: null,
    };
  }

  if (ticket.sessionId !== input.sessionId || ticket.email !== normalizedEmail) {
    return {
      valid: false,
      reason: 'invalid',
      shouldClearTicket: true,
      nextTicketToken: null,
    };
  }

  if (ticket.expiresAt <= now) {
    otpStore.delete(input.sessionId);
    return {
      valid: false,
      reason: 'expired',
      shouldClearTicket: true,
      nextTicketToken: null,
    };
  }

  if (ticket.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(input.sessionId);
    return {
      valid: false,
      reason: 'attempts_exceeded',
      shouldClearTicket: true,
      nextTicketToken: null,
    };
  }

  const expectedCodeSignature = signCodeSignature({
    sessionId: ticket.sessionId,
    email: normalizedEmail,
    expiresAt: ticket.expiresAt,
    code: normalizedCode,
  });

  if (!secureCompare(ticket.codeSignature, expectedCodeSignature)) {
    const nextAttempts = ticket.attempts + 1;
    updateMemoryAttempts(input.sessionId, nextAttempts);

    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(input.sessionId);
      return {
        valid: false,
        reason: 'attempts_exceeded',
        shouldClearTicket: true,
        nextTicketToken: null,
      };
    }

    return {
      valid: false,
      reason: 'invalid',
      shouldClearTicket: false,
      nextTicketToken: encodeTicket({
        sessionId: ticket.sessionId,
        email: ticket.email,
        expiresAt: ticket.expiresAt,
        attempts: nextAttempts,
        codeSignature: ticket.codeSignature,
      }),
    };
  }

  const record = otpStore.get(input.sessionId);
  if (record) {
    if (record.expiresAt <= now || record.email !== normalizedEmail) {
      otpStore.delete(input.sessionId);
      return {
        valid: false,
        reason: 'expired',
        shouldClearTicket: true,
        nextTicketToken: null,
      };
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(input.sessionId);
      return {
        valid: false,
        reason: 'attempts_exceeded',
        shouldClearTicket: true,
        nextTicketToken: null,
      };
    }

    if (!secureCompare(record.code, normalizedCode)) {
      const nextAttempts = record.attempts + 1;
      updateMemoryAttempts(input.sessionId, nextAttempts);
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        return {
          valid: false,
          reason: 'attempts_exceeded',
          shouldClearTicket: true,
          nextTicketToken: null,
        };
      }
      return {
        valid: false,
        reason: 'invalid',
        shouldClearTicket: false,
        nextTicketToken: encodeTicket({
          sessionId: ticket.sessionId,
          email: ticket.email,
          expiresAt: ticket.expiresAt,
          attempts: nextAttempts,
          codeSignature: ticket.codeSignature,
        }),
      };
    }

    otpStore.delete(input.sessionId);
  }

  return {
    valid: true,
    reason: 'ok',
    shouldClearTicket: true,
    nextTicketToken: null,
  };
}

export function verifyOtp(sessionId: string, code: string, email: string, otpTicket: string | null) {
  return verifyOtpAttempt({
    sessionId,
    code,
    email,
    ticketToken: otpTicket,
  }).valid;
}
