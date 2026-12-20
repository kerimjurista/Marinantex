import { headers } from 'next/headers';
import { LocalRecords } from '@/components/guest/workspace';
import { AssistantShellGate } from '@/components/assistant/assistant-shell-gate';
export default async function Template({ children }: { children: React.ReactNode }) {
  const mode = (await headers()).get('x-lexlieu-local');
  if (mode) return <LocalRecords memberId={mode === 'member' ? (await headers()).get('x-lexlieu-member') : null}>{children}</LocalRecords>;
  return (
    <>
      {children}
      <AssistantShellGate />
    </>
  );
}
