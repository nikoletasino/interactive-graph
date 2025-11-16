import React, { Component } from "react";
import * as d3 from "d3";

// Fixed colors for each model
const colors = {
  "GPT-4": "#e41a1c",
  "Gemini": "#377eb8",
  "PaLM-2": "#4daf4a",
  "Claude": "#984ea3",
  "LLaMA-3.1": "#ff7f00",
};

class InteractiveStreamGraph extends Component {
  constructor(props) {
    super(props);
    this.svgRef = React.createRef();
  }

  componentDidUpdate() {
    const chartData = this.props.csvData;

    // If no data yet, do nothing
    if (!chartData || chartData.length === 0) {
      return;
    }

    // Order of models (must match legend + stack)
    // Flipped so GPT-4 is at the bottom in the streamgraph
    const llmModels = ["GPT-4", "Gemini", "PaLM-2", "Claude", "LLaMA-3.1"];

    // 1. Prepare data
    const parseDate = d3.timeParse("%Y-%m-%d");

    const data = chartData
      .map((d) => {
        const obj = { ...d };
        obj.Date = d.Date instanceof Date ? d.Date : parseDate(d.Date);

        llmModels.forEach((key) => {
          obj[key] = +d[key]; // convert to number
        });

        return obj;
      })
      .filter((d) => d.Date);

    const svg = d3.select(this.svgRef.current);
    svg.selectAll("*").remove(); // clear previous drawing

    // SVG size
    const width = +svg.attr("width") || 700;
    const height = +svg.attr("height") || 500;

    const margin = { top: 40, right: 180, bottom: 40, left: 50 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;

    // 2. X scale (time)
    const x = d3
      .scaleTime()
      .domain(d3.extent(data, (d) => d.Date))
      .range([margin.left, margin.left + plotWidth]);

    // 3. Stack for streamgraph
    const stack = d3
      .stack()
      .keys(llmModels)
      .offset(d3.stackOffsetWiggle)
      // Preserve the explicit key order provided above
      .order(d3.stackOrderNone);

    const series = stack(data);

    // 4. Y scale from stacked extents
    const yDomain = [
      d3.min(series, (layer) => d3.min(layer, (d) => d[0])),
      d3.max(series, (layer) => d3.max(layer, (d) => d[1])),
    ];

    const y = d3
      .scaleLinear()
      .domain(yDomain)
      .range([margin.top + plotHeight, margin.top]);

    // 5. Area generator
    const area = d3
      .area()
      .curve(d3.curveCatmullRom.alpha(0.5))
      .x((d) => x(d.data.Date))
      .y0((d) => y(d[0]))
      .y1((d) => y(d[1]));

    // 6. Draw stream layers
    const layers = svg
      .append("g")
      .attr("class", "stream-layers")
      .selectAll("path")
      .data(series)
      .join("path")
      .attr("class", "stream-layer")
      .attr("fill", (d) => colors[d.key])
      .attr("stroke", "#333")
      .attr("stroke-width", 0.5)
      .attr("d", area)
      .attr("opacity", 1);

    // 7. X axis (months)
    const xAxis = d3
      .axisBottom(x)
      .ticks(d3.timeMonth.every(1))
      .tickFormat(d3.timeFormat("%b"));

    svg
      .append("g")
      .attr("transform", `translate(0, ${margin.top + plotHeight})`)
      .call(xAxis);

    // 8. Legend (rendered top-to-bottom with LLaMA at top, GPT-4 at bottom)
    const legend = svg
      .append("g")
      .attr("class", "legend")
      .attr(
        "transform",
        `translate(${margin.left + plotWidth + 20}, ${margin.top})`
      );

    const legendModels = [...llmModels].reverse();

    legendModels.forEach((name, i) => {
      const g = legend.append("g").attr("transform", `translate(0, ${i * 24})`);

      g.append("rect")
        .attr("width", 18)
        .attr("height", 18)
        .attr("fill", colors[name]);

      g.append("text")
        .attr("x", 24)
        .attr("y", 9)
        .attr("dy", "0.35em")
        .style("font-size", "12px")
        .text(name);
    });

    // 9. Tooltip (one shared div)
    let tooltip = d3.select(".stream-tooltip");
    if (tooltip.empty()) {
      tooltip = d3
        .select("body")
        .append("div")
        .attr("class", "stream-tooltip")
        .style("position", "absolute")
        .style("pointer-events", "none")
        .style("background", "white")
        .style("border", "1px solid #ccc")
        .style("border-radius", "4px")
        .style("padding", "8px")
        .style("box-shadow", "0 2px 6px rgba(0,0,0,0.15)")
        .style("display", "none");
    }

    // Helper: draw mini bar chart for a specific model
    const showMiniChart = (event, modelKey) => {
      const modelData = data.map((d) => ({
        date: d.Date,
        value: +d[modelKey],
      }));

      tooltip
        .style("display", "block")
        .style("left", `${event.pageX + 15}px`)
        .style("top", `${event.pageY - 10}px`);

      tooltip.selectAll("*").remove();

      // Mini chart dims
      const miniWidth = 260;
      const miniHeight = 160;
      const miniMargin = { top: 20, right: 10, bottom: 40, left: 40 };

      const miniSvg = tooltip
        .append("svg")
        .attr("width", miniWidth)
        .attr("height", miniHeight);

      const xBar = d3
        .scaleBand()
        .domain(modelData.map((d) => d3.timeFormat("%b")(d.date)))
        .range([miniMargin.left, miniWidth - miniMargin.right])
        .padding(0.1);

      const yBar = d3
        .scaleLinear()
        .domain([0, d3.max(modelData, (d) => d.value)])
        .nice()
        .range([miniHeight - miniMargin.bottom, miniMargin.top]);

      // Axes
      miniSvg
        .append("g")
        .attr("transform", `translate(0, ${miniHeight - miniMargin.bottom})`)
        .call(d3.axisBottom(xBar));

      miniSvg
        .append("g")
        .attr("transform", `translate(${miniMargin.left}, 0)`)
        .call(d3.axisLeft(yBar).ticks(5));

      // Bars
      miniSvg
        .selectAll("rect")
        .data(modelData)
        .join("rect")
        .attr("x", (d) => xBar(d3.timeFormat("%b")(d.date)))
        .attr("y", (d) => yBar(d.value))
        .attr("width", xBar.bandwidth())
        .attr(
          "height",
          (d) => miniHeight - miniMargin.bottom - yBar(d.value)
        )
        .attr("fill", colors[modelKey]);
    };

    // 10. Interactions
    layers
      .on("mousemove", (event, d) => {
        const modelKey = d.key;
        // Keep all layers at full color; only show tooltip
        layers.attr("opacity", 1);
        showMiniChart(event, modelKey);
      })
      .on("mouseleave", () => {
        layers.attr("opacity", 1);
        tooltip.style("display", "none");
      });
  }

  render() {
    return (
      <div style={{ marginTop: 100 }}>
        <svg
          ref={this.svgRef}
          width={700}
          height={500}
          className="svg_parent"
        ></svg>
      </div>
    );
  }
}

export default InteractiveStreamGraph;
