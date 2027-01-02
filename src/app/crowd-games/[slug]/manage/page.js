import { privateMetadata } from '@/lib/seo';
import ManageClient from './ManageClient';

// The host's own page for one show.

export async function generateMetadata() {
  return privateMetadata('crowd-games/[slug]/manage');
}

export default async function ManagePage({ params }) {
  const { slug } = await params;
  return <ManageClient slug={decodeURIComponent(slug)} />;
}
