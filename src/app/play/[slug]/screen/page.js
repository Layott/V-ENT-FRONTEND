import ShowScreen from '@/components/crowd/ShowScreen';
import { privateMetadata } from '@/lib/seo';
import Backdrop from './Backdrop';
import styles from './screen.module.css';

// The stream graphic of one show: an OBS browser source, never indexed.

export async function generateMetadata() {
  return privateMetadata('play/[slug]/screen');
}

export default async function ScreenPage({ params }) {
  const { slug } = await params;
  return (
    <div className={styles.screen}>
      <Backdrop />
      <ShowScreen slug={decodeURIComponent(slug)} className={styles.canvas} />
    </div>
  );
}
