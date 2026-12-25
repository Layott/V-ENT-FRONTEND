import { fetchForMetadata } from '@/lib/seo';

// What a join link opens, read once on the server for the page and its preview.
export const loadJoinLink = (slug, code) => fetchForMetadata(
  `/tournament/${encodeURIComponent(slug)}/join/${encodeURIComponent(code)}/`);
