import { useEffect, useRef, useState } from "react";

export const mint = "#1668c7";
export const chartMuted = "#a9bedb";
export const chartLow = "#e8f0fb";
export const chartText = "#46566b";
export const grid = "#e6ebf2";
const axisStyle = { gridcolor: grid, zerolinecolor: "#c9d6e6", linecolor: "#dfe6ef", tickfont: { color: chartText, size: 11 } };
const axisTitle = (text) => ({ text, font: { size: 12, color: "#5c6b7e" }, standoff: 10 });
const size = { l: 48, r: 14, t: 14, b: 42 };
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
        font: { color: chartText, family: "SUIT, Pretendard, system-ui", size: 11.5 },
        margin: size, hoverlabel: { bgcolor: "#ffffff", bordercolor: "#d5deea", font: { color: "#0f1f33", family: "SUIT, Pretendard, system-ui", size: 12 } },
        legend: { orientation: "h", y: -0.2, font: { size: 11.5, color: "#46566b" } }, ...layout,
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
    xaxis: { title: axisTitle(x), ...axisStyle, automargin: true },
    yaxis: { title: axisTitle(y), ...axisStyle, automargin: true },
  };
}
