import { currentLocale } from '@/lib/seo';
import { privateTitle } from '@/lib/seoCopy';

// The page is a client component and cannot export metadata, so it lives here.
// Setting a new password from an emailed link: an action, not content. Without this the tab and any shared link carried the home page's
// title (found on the Android emulator, 4 December 2026). noindex: there is
// nothing here for a search result to show.
export async function generateMetadata() {
  const locale = await currentLocale();
  return {
    title: privateTitle('reset-password', locale),
    robots: { index: false, follow: false },
  };
}

export default function Layout({ children }) {
  return children;
}
