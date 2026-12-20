type CriticalChallenge = {
  id: string;
  userId: string;
  executionId: string;
  toolName: string;
  expiresAt: number;
  used: boolean;
};

const CRITICAL_CHALLENGE_TTL_MS = 90_000;
const challengeStore = new Map<string, CriticalChallenge>();

function cleanupExpiredChallenges() {
  const now = Date.now();
  for (const [key, value] of challengeStore.entries()) {
    if (value.expiresAt <= now || value.used) {
      challengeStore.delete(key);
    }
  }
}

export function isCriticalToolForSecondConfirmation(toolName: string) {
  return (
    toolName === 'tasks.delete' ||
    toolName === 'clients.message.send' ||
    toolName === 'calendar.extract_tasks'
  );
}

export function createCriticalChallenge(input: {
  userId: string;
  executionId: string;
  toolName: string;
}) {
  cleanupExpiredChallenges();
  const id = crypto.randomUUID();
  const challenge: CriticalChallenge = {
    id,
    userId: input.userId,
    executionId: input.executionId,
    toolName: input.toolName,
    expiresAt: Date.now() + CRITICAL_CHALLENGE_TTL_MS,
    used: false,
  };
  challengeStore.set(id, challenge);
  return {
    challengeId: id,
    expiresInSec: Math.floor(CRITICAL_CHALLENGE_TTL_MS / 1000),
    prompt: 'Kritik işlem için son güvenlik onayını ver.',
  };
}

export function consumeCriticalChallenge(input: {
  challengeId: string;
  userId: string;
  executionId: string;
  toolName: string;
}) {
  cleanupExpiredChallenges();
  const challenge = challengeStore.get(input.challengeId);
  if (!challenge) {
    return false;
  }
  if (
    challenge.userId !== input.userId ||
    challenge.executionId !== input.executionId ||
    challenge.toolName !== input.toolName ||
    challenge.expiresAt <= Date.now() ||
    challenge.used
  ) {
    return false;
  }

  challenge.used = true;
  challengeStore.set(input.challengeId, challenge);
  return true;
}
