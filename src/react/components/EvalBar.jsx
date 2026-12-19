import { useEffect, useRef } from 'react';
import { createEvalBar } from '../../ui/evalbar.js';

/** Vertical evaluation bar: the white share equals White's win%. */
export function EvalBar({ winWhite = 50, score = null, pending = false, orientation = 'white' }) {
  const rootRef = useRef(null);
  const barRef = useRef(null);
  useEffect(() => {
    barRef.current = createEvalBar(rootRef.current);
  }, []);
  useEffect(() => {
    barRef.current?.setOrientation(orientation);
    barRef.current?.set({ winWhite, score, pending });
  }, [winWhite, score, pending, orientation]);
  return <div ref={rootRef} id="evalbar" />;
}
