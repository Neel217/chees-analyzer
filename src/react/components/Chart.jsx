import { useEffect, useRef } from 'react';
import { createChart } from '../../ui/chart.js';

/** Evaluation graph: White's win% over the game. Click or drag to jump to a move. */
export function Chart({ positions, moves, current, total, onSelect }) {
  const rootRef = useRef(null);
  const chartRef = useRef(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useEffect(() => {
    chartRef.current = createChart(rootRef.current, { onSelect: (ply) => selectRef.current?.(ply) });
  }, []);
  useEffect(() => {
    chartRef.current?.update({ positions, moves, current, total });
  }, [positions, moves, current, total]);
  return <div ref={rootRef} id="chart" />;
}
