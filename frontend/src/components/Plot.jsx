import { useEffect, useRef, useState } from "react";

export const mint = "#54d9bb";
export const grid = "#23344b";
const size = { l: 46, r: 12, t: 15, b: 42 };
let plotlyPromise;
const loadPlotly = () => (plotlyPromise ??= import("plotly.js-dist-min").then((module) => module.default ?? module));

export function Plot({ data, layout, label, onPick, plotRef, className = "" }) {
  const host = useRef(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    const node = host.current;
    loadPlotly().then((Plotly) => {
      if (!active) return;
      if (plotRef) plotRef.current = { Plotly, node };
      return Plotly.react(node, data, {
        paper_bgcolor: "transparent", plot_bgcolor: "transparent", autosize: true,
        font: { color: "#a5b8cd", family: "Inter, system-ui", size: 11 },
        margin: size, hoverlabel: { bgcolor: "#18273e", font: { color: "#edf5fc" } },
        legend: { orientation: "h", y: -0.18 }, ...layout,
      }, { displayModeBar: false, responsive: true, scrollZoom: Boolean(layout.scene) }).then(() => {
        if (!active) return;
        node.removeAllListeners?.("plotly_click");
        node.on?.("plotly_click", (event) => onPickRef.current?.(event.points?.[0]));
        setError(null);
      });
    }).catch(() => { if (active) setError("차트를 표시할 수 없습니다."); });
    return () => { active = false; };
  }, [data, layout, plotRef]);

  useEffect(() => {
    const node = host.current;
    const resize = new ResizeObserver(() => {
      loadPlotly().then((Plotly) => {
        if (node.isConnected && node.data && node.clientWidth) Plotly.Plots.resize(node).catch(() => {});
      }).catch(() => {});
    });
    resize.observe(node);
    return () => {
      resize.disconnect();
      loadPlotly().then((Plotly) => { if (!node.isConnected) Plotly.purge(node); }).catch(() => {});
    };
  }, []);

  return <div className={`plot-wrap ${className}`} role="region" aria-label={label}>
    <div ref={host} className="plot" />
    {error && <p className="state" role="status">{error}</p>}
  </div>;
}

export function axes(x, y) {
  return {
    xaxis: { title: x, gridcolor: grid, zerolinecolor: grid, automargin: true },
    yaxis: { title: y, gridcolor: grid, zerolinecolor: grid, automargin: true },
  };
}
