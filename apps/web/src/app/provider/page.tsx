import Preview from './Preview';
import { LiveWorkspace } from '../../components/LiveWorkspace';
import { loadWebPublicConfig } from '../../lib/env';

export const dynamic = 'force-dynamic';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  if (loadWebPublicConfig().enableDemoFixtures) return <Preview />;
  return <LiveWorkspace kind="provider" scope={(await searchParams).scope} />;
}
