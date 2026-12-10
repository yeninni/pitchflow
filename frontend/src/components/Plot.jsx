import { useEffect, useRef, useState } from "react";

export const mint = "#168c78";
export const chartMuted = "#8ebdb4";
export const chartLow = "#e8f3f0";
export const chartText = "#172b42";
export const grid = "#e2e8f0";
const axisStyle = { gridcolor: grid, zerolinecolor: "#c8d7e2", linecolor: grid, tickfont: { color: chartText } };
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
        paper_bgcolor: "#ffffff", plot_bgcolor: "#ffffff", autosize: true,
        font: { color: chartText, family: "Inter, system-ui", size: 11 },
        margin: size, hoverlabel: { bgcolor: "#f5f9fc", bordercolor: "#cfdee8", font: { color: "#182f4c" } },
        legend: { orientation: "h", y: -0.18 }, ...layout,
        xaxis: { ...axisStyle, ...layout.xaxis }, yaxis: { ...axisStyle, ...layout.yaxis },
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
    xaxis: { title: x, ...axisStyle, automargin: true },
    yaxis: { title: y, ...axisStyle, automargin: true },
  };
}
