// Reference: https://www.jmlr.org/papers/volume11/journee10a/journee10a.pdf
// https://theory.stanford.edu/~tim/s15/l/l8.pdf
// Main PCA Refrence: https://www.geeksforgeeks.org/data-analysis/principal-component-analysis-pca/

const STATE_LIST = ["MD", "AL", "AZ", "MN", "MS", "OK", "SC", "SD", "TX", "WY"];

const STATE_ID = {
    "AL": "01", "AK": "02", "AZ": "04", "AR": "05", "CA": "06", "CO": "08", "CT": "09", "DE": "10", "FL": "12", "GA": "13",
    "HI": "15", "ID": "16", "IL": "17", "IN": "18", "IA": "19", "KS": "20", "KY": "21", "LA": "22", "ME": "23", "MD": "24",
    "MA": "25", "MI": "26", "MN": "27", "MS": "28", "MO": "29", "MT": "30", "NE": "31", "NV": "32", "NH": "33", "NJ": "34",
    "NM": "35", "NY": "36", "NC": "37", "ND": "38", "OH": "39", "OK": "40", "OR": "41", "PA": "42", "RI": "44", "SC": "45",
    "SD": "46", "TN": "47", "TX": "48", "UT": "49", "VT": "50", "VA": "51", "WA": "53", "WV": "54", "WI": "55", "WY": "56"
};

const STATE_FULL = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland",
    "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey",
    "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina",
    "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming"
};

const chartWidth = 640, chartHeight = 440;
const padding = 30;
const duration = 800;

let currentState = "MD";
let usMapData = null;
let usCountiesGeog = null;
let currentVis = null;


// PCA USING NUMERIC.JS

function pcaTopK(X, k = 2) {
    const n = X.length;
    const m = X[0].length;

    // GeeksforGeeks Step 2: Covariance Matrix (C = X^T * X / (n-1))
    // numeric.dot handles the entire matrix multiplication at once
    const Xt = numeric.transpose(X);
    const C = numeric.dot(Xt, X);

    // Divide by (n-1)
    for (let i = 0; i < m; i++) {
        for (let j = 0; j < m; j++) C[i][j] /= (n - 1);
    }

    // two-component iterative solve
    const components = [];
    for (let component = 0; component < Math.min(k, m); component++) {
        let vector = Array.from({ length: m }, (_, i) => Math.sin((i + 1) * (component + 1)));
        const orthogonalize = candidate => {
            for (const previous of components) {
                const projection = numeric.dot(candidate, previous);
                for (let i = 0; i < m; i++) candidate[i] -= projection * previous[i];
            }
            const magnitude = Math.hypot(...candidate);
            if (magnitude > 0) {
                for (let i = 0; i < m; i++) candidate[i] /= magnitude;
            }
            return magnitude;
        };
        orthogonalize(vector);
        for (let iteration = 0; iteration < 1000; iteration++) {
            const next = numeric.dot(C, vector);
            if (orthogonalize(next) < 1e-12) break;

            const alignment = Math.abs(numeric.dot(vector, next));
            vector = next;
            if (1 - alignment < 1e-10) break;
        }
        components.push(vector);
    }

    // GeeksforGeeks Step 4: Project Data (Scores = X * Components)
    const componentsT = numeric.transpose(components); // shape: (k, m)
    const scores = numeric.dot(X, componentsT); // shape: (n, k)

    return { components, scores };
}


// DATA CLEAN & PULLING

function cleanName(name) {
    if (!name) return "";
    return name.toUpperCase()
        .replace(/SAINT /g, "ST ")
        .replace(/[^A-Z0-9]/g, "")
        .replace(/COUNTY$/, "");
}

async function getData(stateCode) {
    if (!usMapData) usMapData = await d3.json("https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json");
    if (!usCountiesGeog) usCountiesGeog = topojson.feature(usMapData, usMapData.objects.counties).features;

    const raw = await d3.csv(`./data/${stateCode.toLowerCase()}.csv`);
    if (!raw.length) throw new Error(`CSV is empty or not found.`);

    const countyMap = new Map();
    let officeTotals = { DEM: {}, REP: {} };

    const countyVotes = new Map();

    raw.forEach(row => {
        const party = row.party;
        if (party !== "DEM" && party !== "REP") return;
        if (!row.county || !row.office) return;

        const cName = cleanName(row.county);
        const office = row.office;
        const votes = +row.votes;

        const totals = countyVotes.get(cName) || { DEM: 0, REP: 0 };
        totals[party] += votes;
        countyVotes.set(cName, totals);

        if (!officeTotals[party][office]) officeTotals[party][office] = 0;
        officeTotals[party][office] += votes;

        if (!countyMap.has(cName)) countyMap.set(cName, {});
        const cData = countyMap.get(cName);

        if (!cData[office]) cData[office] = { DEM: 0, REP: 0, total: 0 };
        cData[office][party] += votes;
        cData[office].total += votes;
    });

    const offices = [...new Set(raw.map(r => r.office))].filter(Boolean);
    const features = [];

    offices.forEach(office => {
        const demVotes = officeTotals.DEM[office] || 0;
        const repVotes = officeTotals.REP[office] || 0;

        if (demVotes > 0 || repVotes > 0) {
            features.push({ office, party: "DEM" });
            features.push({ office, party: "REP" });
        }
    });

    const countyNames = [...countyMap.keys()];
    const matrixX = countyNames.map(cName => {
        const cData = countyMap.get(cName);
        return features.map(({ office, party }) => {
            const race = cData[office];
            if (!race || race.total === 0) return 0;
            return race[party] / race.total;
        });
    });

    // GeeksforGeeks Step 1: Standardize the Data (Mean-Centering)
    const featu_len = features.length;
    const colMean = new Array(featu_len).fill(0);
    matrixX.forEach(row => row.forEach((x, j) => { colMean[j] += x; }));
    for (let j = 0; j < featu_len; j++) colMean[j] /= matrixX.length;
    const Xc = matrixX.map(row => row.map((x, j) => x - colMean[j]));

    const { scores } = pcaTopK(Xc, 2);

    let demAlignment = 0;
    countyNames.forEach((name, i) => {
        const totals = countyVotes.get(name);
        const totalVotes = totals.DEM + totals.REP;
        if (totalVotes > 0) {
            const demShare = totals.DEM / totalVotes;
            demAlignment += scores[i][0] * (demShare - 0.5);
        }
    });

    const sign = demAlignment >= 0 ? 1 : -1;
    scores.forEach(s => { s[0] *= sign; });

    const byName = new Map();
    countyNames.forEach((name, i) => {
        byName.set(name, { pc1: scores[i][0], pc2: scores[i][1] });
    });

    const stateFeatures = usCountiesGeog.filter(f => f.id.startsWith(STATE_ID[stateCode]));

    const result = stateFeatures.map(f => {
        const key = cleanName(f.properties.name);
        const d = byName.get(key);
        const totals = countyVotes.get(key) || { DEM: 0, REP: 0 };
        return {
            ...f,
            name: f.properties.name,
            demVotes: totals.DEM,
            repVotes: totals.REP,
            pc1: d ? d.pc1 : 0,
            pc2: d ? d.pc2 : 0,
        };
    });
    console.log(result);
    return result;
}

// D3 RENDERING

function makeChart(sel, states, stateCode) {
    const svg = d3.select(sel);
    svg.selectAll("*").remove();

    const projection = d3
        .geoAlbersUsa()
        .fitExtent([[0, 28], [chartWidth, chartHeight]], {
            type: "FeatureCollection",
            features: states
        });
    const path = d3.geoPath().projection(projection);

    const maxAbsPc1 = d3.max(states, d => Math.abs(d.pc1)) || 0.1;
    const maxAbsPc2 = d3.max(states, d => Math.abs(d.pc2)) || 0.1;

    const px = d3.scaleLinear([-maxAbsPc1, maxAbsPc1], [padding + 40, chartWidth - padding - 40]);
    const py = d3.scaleLinear([-maxAbsPc2, maxAbsPc2], [chartHeight - padding - 20, padding + 20]);
    const pr = d3.scaleSqrt([0, maxAbsPc1], [5, 20]);

    const color = d3.scaleSequential(d3.interpolateRdBu).domain([-maxAbsPc1, maxAbsPc1]);

    const gMap = svg.append("g");
    const gScatter = svg.append("g");
    const gScatterRings = svg.append("g");
    const gAxes = svg.append("g").attr("opacity", 0);
    const caption = svg.append("text").attr("class", "caption").attr("x", chartWidth / 2).attr("y", 16);

    // map tooltip
    const tooltipId = `${sel.slice(1)}-county-tooltip`;
    const tooltip = d3.select("body")
        .selectAll(`#${tooltipId}`)
        .data([null])
        .join("div")
        .attr("id", tooltipId)
        .attr("class", "county-tooltip")
        .style("position", "fixed")
        .style("pointer-events", "none")
        .style("z-index", 1000)
        .style("opacity", 0)
        .style("padding", "8px 10px")
        .style("background", "#111")
        .style("color", "#fff")
        .style("border", "1px solid #777")
        .style("border-radius", "4px")
        .style("white-space", "pre-line");

    const lowOpacity = 0.25;
    let activeView = "map";
    let countyOpacity = 0;
    let scatterOpacity = 0;
    let ringsOpacity = 0;

    const countyPaths = gMap.selectAll("path").data(states).join("path")
        .attr("class", "county").attr("d", path).attr("fill", d => color(d.pc1))
        .attr("stroke", "#0b0f12").attr("stroke-width", 0.5).attr("opacity", 1);

    // County map hover events
    countyPaths
        .on("mouseenter", (event, d) => {
            d3.select(event.currentTarget).attr("opacity", 1);
            tooltip.style("opacity", 1)
                .text(`${d.name}\nPC1: ${d.pc1.toFixed(3)}\nDEM: ${d.demVotes.toLocaleString()}\nREP: ${d.repVotes.toLocaleString()}`);
        })
        .on("mousemove", event => {
            const node = tooltip.node();
            const left = Math.max(8, Math.min(event.clientX + 14, window.innerWidth - node.offsetWidth - 8));
            const top = Math.max(8, Math.min(event.clientY + 14, window.innerHeight - node.offsetHeight - 8));

            tooltip.style("left", `${left}px`).style("top", `${top}px`);
        })
        .on("mouseleave", event => {
            d3.select(event.currentTarget).attr("opacity", countyOpacity);
            tooltip.style("opacity", 0);
        });

    const positionTooltip = event => {
        const node = tooltip.node();
        const left = Math.max(8, Math.min(event.clientX + 14, window.innerWidth - node.offsetWidth - 8));
        const top = Math.max(8, Math.min(event.clientY + 14, window.innerHeight - node.offsetHeight - 8));
        tooltip.style("left", `${left}px`).style("top", `${top}px`);
    };

    const bindTooltip = (selection, content, highlightOnHover = false) => selection
        .on("mouseenter", (event, d) => {
            tooltip.style("opacity", 1).text(content(d));
            highlightCounty(d, true);
            positionTooltip(event);
        })
        .on("mousemove", positionTooltip)
        .on("mouseleave", (event, d) => {
            tooltip.style("opacity", 0);
            highlightCounty(d, false);
        });

    const scatterPoints = gScatter.selectAll("circle").data(states).join("circle")
        .attr("cx", d => px(d.pc1)).attr("cy", d => py(d.pc2)).attr("r", 6)
        .attr("fill", d => color(d.pc1)).attr("stroke", "#0b0f12").attr("opacity", 0);
    bindTooltip(
        scatterPoints,
        d => `${d.name}\nPC1: ${d.pc1.toFixed(3)}\nPC2: ${d.pc2.toFixed(3)}`
    );

    const ringPoints = gScatterRings.selectAll("circle").data(states).join("circle")
        .attr("cx", d => px(d.pc1)).attr("cy", d => py(d.pc2))
        .attr("fill", "none").attr("stroke", "crimson").attr("stroke-width", 1.5).attr("r", 0).attr("opacity", 0);

    const highlightCounty = (county, active) => {
        const ringActive = active && activeView === "ring";
        scatterPoints.filter(d => d.name === county.name)
            .attr("opacity", active ? 1 : scatterOpacity);
        ringPoints.filter(d => d.name === county.name)
            .attr("opacity", ringActive ? 1 : ringsOpacity)
            .attr("r", activeView === "ring"
                ? ringActive ? Math.max(pr(Math.abs(county.pc1)), 8) : pr(Math.abs(county.pc1))
                : 0)
            .attr("stroke-width", ringActive ? 3 : 1.5);
    };

    const xAxis = d3.axisBottom(px).ticks(5).tickSizeOuter(0);
    const yAxis = d3.axisLeft(py).ticks(5).tickSizeOuter(0);

    gAxes.append("g").attr("class", "x-axis").attr("transform", `translate(0,${py(0)})`).call(xAxis);
    gAxes.append("g").attr("class", "y-axis").attr("transform", `translate(${px(0)},0)`).call(yAxis);
    gAxes.append("text").attr("x", chartWidth / 2).attr("y", chartHeight - 6).attr("text-anchor", "middle").attr("class", "axis-label").text("PC1 (partisan lean)");
    gAxes.append("text").attr("transform", "rotate(-90)").attr("x", -chartHeight / 2).attr("y", 14).attr("text-anchor", "middle").attr("class", "axis-label").text("PC2 (secondary contrast)");

    const views = {
        map: { axes: 0, rings: 0, caption: `${STATE_FULL[stateCode]} - PC1 ` },
        pca: { axes: 1, rings: 0, caption: `${stateCode} counties in PC space` },
        ring: { axes: 1, rings: 1, caption: "Rings = magnitude of PC1 " },
    };

    function update(name, isInit = false) {
        // hide tooltips (only the ones for the relevant chart will be shown)
        d3.selectAll(".county-tooltip").style("opacity", 0);

        const v = views[name];
        activeView = name;
        const mapOpacity = v.axes ? 0 : 1;
        const dotOpacity = v.axes ? 1 : 0;
        countyOpacity = mapOpacity ? lowOpacity : 0;
        gMap.style("pointer-events", mapOpacity ? "auto" : "none");
        gScatter.style("pointer-events", dotOpacity ? "auto" : "none");
        gScatterRings.style("pointer-events", v.rings ? "auto" : "none");

        scatterOpacity = dotOpacity ? lowOpacity : 0;
        ringsOpacity = v.rings ? lowOpacity : 0;

        if (isInit) {
            gMap.selectAll("path").attr("opacity", countyOpacity);
            gScatter
                .selectAll("circle")
                .attr("opacity", scatterOpacity);
            gAxes.attr("opacity", v.axes);
            gScatterRings
                .selectAll("circle")
                .attr("r", d => v.rings ? pr(Math.abs(d.pc1)) : 0)
                .attr("opacity", ringsOpacity);
            caption.text(v.caption);
            return;
        }

        const t = d3.transition().duration(duration);
        gMap.selectAll("path").transition(t).attr("opacity", countyOpacity);
        gScatter
            .selectAll("circle")
            .transition(t)
            .attr("opacity", scatterOpacity);
        gAxes.transition(t).attr("opacity", v.axes);
        gScatterRings
            .selectAll("circle")
            .transition(t)
            .attr("r", d => v.rings ? pr(Math.abs(d.pc1)) : 0)
            .attr("opacity", ringsOpacity);
        caption.transition().duration(200).attr("opacity", 0)
            .on("end", () => caption.text(v.caption).transition().duration(200).attr("opacity", 1));
    }

    update("map", true);
    return { update };
}


//

async function loadState(stateCode) {
    try {
        const states = await getData(stateCode);

        const newScroll = makeChart("#vis", states, stateCode);
        const newClick = makeChart("#vis2", states, stateCode);

        currentVis = { scroll: newScroll, click: newClick };

        const steps = [...document.querySelectorAll("div.step")];
        window.currentObserver?.disconnect();
        if (window.currentScrollHandler) {
            window.removeEventListener("scroll", window.currentScrollHandler);
            window.removeEventListener("resize", window.currentScrollHandler);
        }

        const pickCurrStep = () => {
            const viewportMid = window.innerHeight / 2;
            let best = null;
            let bestDist = Infinity;
            for (const s of steps) {
                const r = s.getBoundingClientRect();
                const dist = Math.abs((r.top + r.height / 2) - viewportMid);
                if (dist < bestDist) { bestDist = dist; best = s; }
            }
            return best;
        };

        let lastView = null;

        const applyCurrStep = () => {
            const active = pickCurrStep();
            if (!active) return;
            steps.forEach(s => s.classList.toggle("on", s === active));
            const view = active.dataset.view;
            if (view && view !== lastView && view in { map: 1, pca: 1, ring: 1 }) {
                lastView = view;
                currentVis.scroll.update(view);
            }
        };

        const onScroll = () => applyCurrStep();
        window.currentScrollHandler = onScroll;
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        applyCurrStep();

        const clickOrder = ["pca", "ring", "map"];
        let ci = -1;
        const text = document.getElementById("text2");

        const advance = () => {
            ci = (ci + 1) % clickOrder.length;
            currentVis.click.update(clickOrder[ci]);
            text.style.opacity = 0;
            setTimeout(() => {
                const label = clickOrder[ci] === "map" ? "Map View" : clickOrder[ci] === "pca" ? "PCA View" : "High-Margin Rings";
                text.textContent = `${STATE_FULL[stateCode]} - ${label} (click to toggle)`;
                text.style.opacity = 1;
            }, 250);
        };

        document.getElementById("vis2").onclick = advance;
        text.onclick = advance;
        text.textContent = `Click the chart to explore ${STATE_FULL[stateCode]}`;
        text.style.color = "#e8edf1";

    } catch (error) {
        console.error(`Error loading ${STATE_FULL[stateCode]}:`, error);
        const text = document.getElementById("text2");
        if (text) {
            text.textContent = `Data for ${STATE_FULL[stateCode]} not found or malformed.`;
            text.style.color = "#ff4b72";
        }
    }
}

async function init() {
    const dotsContainer = document.getElementById("dots");
    dotsContainer.innerHTML = "";
    let stateIdx = STATE_LIST.indexOf(currentState);
    const btnPrev = document.getElementById("btn-prev");
    const btnNext = document.getElementById("btn-next");

    const syncNav = () => {
        document.querySelectorAll(".dot").forEach((d, i) => d.classList.toggle("active", i === stateIdx));
        btnPrev.disabled = stateIdx === 0;
        btnNext.disabled = stateIdx === STATE_LIST.length - 1;
    };

    const changeStateTo = async (idx) => {
        stateIdx = Math.max(0, Math.min(STATE_LIST.length - 1, idx));
        currentState = STATE_LIST[stateIdx];
        syncNav();
        await loadState(currentState);
    };

    STATE_LIST.forEach(state => {
        const dot = document.createElement("div");
        dot.className = `dot${state === currentState ? " active" : ""}`;
        dot.dataset.state = state;
        dot.onclick = () => changeStateTo(STATE_LIST.indexOf(state));
        dotsContainer.appendChild(dot);
    });

    btnPrev.onclick = () => changeStateTo(stateIdx - 1);
    btnNext.onclick = () => changeStateTo(stateIdx + 1);
    syncNav();
    await loadState(currentState);
}

document.addEventListener("DOMContentLoaded", init);