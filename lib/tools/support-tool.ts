import type { AssistantTool, ToolExecutionInput } from '@/lib/tools/types';

function buildHandoffSummary(input: ToolExecutionInput) {
  const reason = typeof input.params.reason === 'string' ? input.params.reason.trim() : '';
  const trimmedReason = reason.length > 0 ? reason.slice(0, 320) : 'Kullanıcı canlı destek devri talep etti.';
  const userName = input.context.user.name ?? 'Kullanıcı';
  const timestamp = input.context.now.toLocaleString('tr-TR');
  return `[${timestamp}] ${userName}: ${trimmedReason}`;
}

export const supportHandoffTool: AssistantTool = {
  name: 'support.handoff',
  label: 'Canlı desteğe devret',
  description: 'Kullanıcı talebini özetleyip canlı destek ekranına taşır.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const handoffSummary = buildHandoffSummary(input);
    return {
      summary: 'Canlı destek devri için kısa özet hazırlandı.',
      preview: {
        handoffSummary,
      },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const handoffSummary = buildHandoffSummary(input);
    const encodedSummary = encodeURIComponent(handoffSummary);
    return {
      summary: 'Canlı destek devri başlatıldı. Özet ilgili ekrana aktarıldı.',
      output: {
        handoffSummary,
        directiveType: 'NAVIGATE',
        route: `/messages?handoff=assistant&summary=${encodedSummary}`,
      },
    };
  },
};
