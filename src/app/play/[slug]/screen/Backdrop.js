'use client';

// Dark bars beside the picture on a venue screen that is not 16 by 9. Inside OBS,
// which puts its own object on the page, nothing around the picture is painted.
import { useEffect, useState } from 'react';
import styles from './screen.module.css';

export default function Backdrop() {
  const [outside, setOutside] = useState(false);
  useEffect(() => { setOutside(!window.obsstudio); }, []);
  return outside ? <div className={styles.backdrop} /> : null;
}
