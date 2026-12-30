import React, {useEffect, useRef, useState} from 'react';
import {useLocation} from '@docusaurus/router';
import {translate} from '@docusaurus/Translate';
import styles from './styles.module.css';

export default function ReadingProgressBar(): React.JSX.Element {
  const {pathname} = useLocation();
  const barRef = useRef<HTMLDivElement>(null);
  const lastPercentRef = useRef<number>(0);
  const [percent, setPercent] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const docEl = document.documentElement;
      const maxScroll = Math.max(0, docEl.scrollHeight - docEl.clientHeight);
      const scrollTop = window.scrollY || docEl.scrollTop || 0;
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio})`;
      }

      const nextPercent = Math.round(ratio * 100);
      if (nextPercent !== lastPercentRef.current) {
        lastPercentRef.current = nextPercent;
        setPercent(nextPercent);
      }
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(update);
    };

    schedule();

    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule, {passive: true});

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule);
      observer.observe(document.documentElement);
      if (document.body) {
        observer.observe(document.body);
      }
    }

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [pathname]);

  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-label={translate({id: 'readingProgress.label', message: '章节阅读进度'})}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-markdown-exclude
      data-reading-progress-bar="true"
    >
      <div ref={barRef} className={styles.fill} />
    </div>
  );
}
