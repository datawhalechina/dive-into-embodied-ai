import {useEffect, useRef, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import type {CameraMode, createScene, Snapshot} from './scene';
import type {BackdropId} from './backdrops';
import type {ArenaId} from '@site/simulation/runtime/arenas.mjs';

export type Mode = 'manual' | 'showcase';
export type Joint = {name: string; min: number; max: number};
export function useSimulation(
  id: string,
  arena: ArenaId,
  distance: number,
  initialHeading: number,
  mode: Mode,
  backdrop: BackdropId,
  cameraMode: CameraMode,
  canvasLabel: string,
) {
  const assetBase = useBaseUrl('/simulation-assets/');
  const host = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const latest = useRef({mode, backdrop, cameraMode}); latest.current = {mode, backdrop, cameraMode};
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [joints, setJoints] = useState<Joint[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const send = (message: object) => worker.current?.postMessage(message);

  useEffect(() => {
    if (!attempt) return;
    let disposed = false, failed = false, localWorker: Worker | null = null;
    let localScene: ReturnType<typeof createScene> | null = null;
    let inView = true, lastUi = 0;
    setStatus('loading'); setSnapshot(null); setError(''); setJoints([]); setSkills([]);
    const fail = (detail: string) => {
      if (disposed || failed) return;
      failed = true;
      setError(detail); setStatus('error'); localWorker?.terminate();
      localScene?.setVisible(false);
    };
    const visibility = () => {
      const visible = inView && !document.hidden;
      setSuspended(!visible);
      localWorker?.postMessage({type: 'visibility', value: visible});
      localScene?.setVisible(visible);
    };
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; visibility(); });
    if (surface.current) observer.observe(surface.current);
    document.addEventListener('visibilitychange', visibility);
    const timeout = setTimeout(() => fail('Loading timed out. Check the connection and retry.'), 90000);
    import('./scene').then(({createScene}) => {
      if (disposed || failed || !host.current) return;
      localScene = createScene(
        host.current,
        distance,
        canvasLabel,
        () => fail('WebGL context lost.'),
        `${assetBase}backdrops/`,
        initialHeading,
      );
      localScene.setCameraMode(latest.current.cameraMode);
      localScene.setBackdrop(latest.current.backdrop);
      scene.current = localScene;
      localWorker = new Worker(`${assetBase}worker.mjs?v=game-hud-8`, {type: 'module'});
      worker.current = localWorker;
      localWorker.onerror = event => fail(event.message);
      localWorker.onmessage = ({data}) => {
        if (disposed || failed) return;
        try {
          if (data.type === 'error') { clearTimeout(timeout); fail(data.detail); }
          if (data.type === 'ready') {
            clearTimeout(timeout); localScene!.load(data.geometry); setJoints(data.joints ?? []); setSkills(data.skills ?? []); setStatus('ready');
            localWorker!.postMessage({type: 'mode', value: latest.current.mode}); visibility();
          }
          if (data.type === 'state') {
            localScene!.update(data);
            if (performance.now() - lastUi > 100 || data.time === 0) { setSnapshot(data); lastUi = performance.now(); }
          }
        } catch (reason) { fail(String(reason)); }
      };
      localWorker.postMessage({type: 'init', id, arena, mode: latest.current.mode}); visibility();
    }).catch(reason => fail(String(reason)));
    return () => {
      disposed = true; clearTimeout(timeout); observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      localWorker?.terminate(); localScene?.dispose(); worker.current = null; scene.current = null;
    };
  }, [attempt, id, arena, distance, initialHeading, assetBase, canvasLabel]);
  useEffect(() => { send({type: 'mode', value: mode}); }, [mode]);
  useEffect(() => { scene.current?.setBackdrop(backdrop); }, [backdrop]);
  useEffect(() => { scene.current?.setCameraMode(cameraMode); }, [cameraMode]);
  return {assetBase, host, surface, scene, status, error, snapshot, suspended, joints, skills, send, start: () => setAttempt(value => value + 1)};
}
