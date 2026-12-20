import { PortalDemoPanel } from '@/components/dashboard/portal-demo-panel';
import { redirect } from 'next/navigation';

export default function PortalDemoPage() {
  if (process.env.NEXT_PUBLIC_PORTAL_DEMO_IN_SIDEBAR !== 'true') {
    redirect('/dashboard');
  }

  return <PortalDemoPanel />;
}
