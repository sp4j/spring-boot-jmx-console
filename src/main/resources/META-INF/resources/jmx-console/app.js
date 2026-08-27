(function () {
    const tabs = document.getElementById("tabs");
    const refreshButton = document.getElementById("refresh-btn");
    const historySelect = document.getElementById("history-length");
    const connectionStatus = document.getElementById("connection-status");
    const lastUpdate = document.getElementById("last-update");
    const tabNames = ["overview", "memory", "threads", "classes", "vm-summary", "mbeans"];

    const state = {
        activeTab: "overview",
        maxHistoryPoints: Number(historySelect.value),
        selectedThreadId: null,
        threadsSort: {key: "cpuTimeNs", direction: "desc"},
        memorySort: {key: "used", direction: "desc"},
        selectedMBean: null,
        mbeans: null,
        mbeansPaneWidthPx: null,
        mbeanFilter: "",
        mbeanExpanded: {},
        history: {
            heapUsed: [],
            nonHeapUsed: [],
            cpuLoad: [],
            threadCount: [],
            loadedClasses: []
        }
    };

    tabs.addEventListener("click", function (event) {
        const button = event.target.closest("button[data-tab]");
        if (!button) {
            return;
        }
        setActiveTab(button.dataset.tab, {updateHistory: true});
    });

    window.addEventListener("popstate", function () {
        setActiveTab(resolveTabFromLocation(), {updateHistory: false});
    });

    refreshButton.addEventListener("click", function () {
        if (state.activeTab === "mbeans") {
            state.mbeans = null;
        }
        renderActiveTab();
    });

    historySelect.addEventListener("change", function () {
        state.maxHistoryPoints = Number(historySelect.value);
        trimAllHistory();
        renderActiveTab();
    });

    function setActiveTab(tabName, options) {
        const tab = tabNames.indexOf(tabName) >= 0 ? tabName : "overview";
        const updateHistory = !options || options.updateHistory !== false;
        state.activeTab = tab;
        document.querySelectorAll("#tabs button").forEach(function (btn) {
            btn.classList.toggle("active", btn.dataset.tab === tab);
        });
        document.querySelectorAll(".tab-panel").forEach(function (panel) {
            panel.classList.toggle("active", panel.id === "tab-" + tab);
        });
        if (updateHistory) {
            updateLocationForTab(tab);
        }
        renderActiveTab();
    }

    function updateLocationForTab(tabName) {
        const targetPath = "/jmx-console/" + tabName;
        if (window.location.pathname !== targetPath) {
            window.history.pushState({tab: tabName}, "", targetPath);
        }
    }

    function resolveTabFromLocation() {
        const prefix = "/jmx-console/";
        const path = window.location.pathname;
        if (path === "/jmx-console" || path === "/jmx-console/" || path === "/jmx-console/index.html") {
            return "overview";
        }
        if (path.indexOf(prefix) === 0) {
            const slug = path.substring(prefix.length);
            if (tabNames.indexOf(slug) >= 0) {
                return slug;
            }
        }
        return "overview";
    }

    async function renderActiveTab() {
        try {
            if (state.activeTab === "overview") {
                await renderOverview();
            } else if (state.activeTab === "memory") {
                await renderMemory();
            } else if (state.activeTab === "threads") {
                await renderThreads();
            } else if (state.activeTab === "classes") {
                await renderClasses();
            } else if (state.activeTab === "vm-summary") {
                await renderVmSummary();
            } else if (state.activeTab === "mbeans") {
                await renderMBeans();
            }
            connectionStatus.textContent = "Connected to current JVM";
            lastUpdate.textContent = "Last update: " + new Date().toLocaleTimeString();
        } catch (error) {
            connectionStatus.textContent = "Connection error: " + error.message;
        }
    }

    async function renderOverview() {
        const data = await fetchJson("/jmx-console/api/overview");
        pushPoint(state.history.heapUsed, data.heap && data.heap.used);
        pushPoint(state.history.nonHeapUsed, data.nonHeap && data.nonHeap.used);
        pushPoint(state.history.cpuLoad, data.processCpuLoad == null ? 0 : data.processCpuLoad * 100);
        pushPoint(state.history.threadCount, data.threadCount);
        pushPoint(state.history.loadedClasses, data.loadedClassCount);

        const panel = document.getElementById("tab-overview");
        panel.innerHTML =
            "<div class='kpi-row'>" +
            kpi("Uptime", formatUptime(data.uptimeMs)) +
            kpi("Heap", formatBytes(data.heap && data.heap.used)) +
            kpi("Threads", data.threadCount) +
            kpi("Classes", data.loadedClassCount) +
            "</div>" +
            "<div class='grid-two'>" +
            "<div class='panel'><h3>Heap / Non-Heap Usage</h3><canvas id='overview-mem-chart' class='chart'></canvas><div class='chart-legend'>Heap (blue), Non-Heap (orange)</div></div>" +
            "<div class='panel'><h3>CPU / Threads</h3><canvas id='overview-cpu-chart' class='chart'></canvas><div class='chart-legend'>CPU % (red), Thread count (green)</div></div>" +
            "</div>" +
            "<div class='panel'>" +
            "<h3>VM Information</h3>" +
            "<table><tbody>" +
            row("Process", data.pid) +
            row("JVM", data.vmName + " " + data.vmVersion) +
            row("Vendor", data.vmVendor) +
            row("OS", data.osName + " " + data.osVersion + " (" + data.osArch + ")") +
            row("Processors", data.availableProcessors) +
            row("System load", data.systemLoadAverage) +
            row("Process CPU", formatPercent(data.processCpuLoad)) +
            "</tbody></table>" +
            "</div>";

        drawChart("overview-mem-chart", [
            {color: "#2563eb", points: state.history.heapUsed},
            {color: "#d97706", points: state.history.nonHeapUsed}
        ]);
        drawChart("overview-cpu-chart", [
            {color: "#dc2626", points: state.history.cpuLoad},
            {color: "#16a34a", points: state.history.threadCount}
        ]);
    }

    async function renderMemory() {
        const data = await fetchJson("/jmx-console/api/memory");
        pushPoint(state.history.heapUsed, data.heap && data.heap.used);
        pushPoint(state.history.nonHeapUsed, data.nonHeap && data.nonHeap.used);
        const sortedPools = sortItems((data.memoryPools || []).slice(), state.memorySort, poolSortValue);

        const panel = document.getElementById("tab-memory");
        panel.innerHTML =
            "<div class='actions'><button id='gc-btn'>Perform GC</button><span class='muted'>Forces local JVM garbage collection.</span></div>" +
            "<div class='grid-two'>" +
            memoryPanel("Heap", data.heap) +
            memoryPanel("Non-Heap", data.nonHeap) +
            "</div>" +
            "<div class='panel'><h3>Memory Usage Timeline</h3><canvas id='memory-chart' class='chart'></canvas><div class='chart-legend'>Heap (blue), Non-Heap (orange)</div></div>" +
            "<div class='panel'><h3>Memory Pools</h3><div class='table-scroll'><table><thead><tr>" +
            "<th data-sort-key='name' class='" + sortHeaderClass(state.memorySort, "name") + "'>Name</th>" +
            "<th data-sort-key='type' class='" + sortHeaderClass(state.memorySort, "type") + "'>Type</th>" +
            "<th data-sort-key='used' class='" + sortHeaderClass(state.memorySort, "used") + "'>Used</th>" +
            "<th data-sort-key='committed' class='" + sortHeaderClass(state.memorySort, "committed") + "'>Committed</th>" +
            "<th data-sort-key='max' class='" + sortHeaderClass(state.memorySort, "max") + "'>Max</th>" +
            "<th data-sort-key='usedPercent' class='" + sortHeaderClass(state.memorySort, "usedPercent") + "'>Used %</th>" +
            "</tr></thead><tbody>" +
            sortedPools.map(function (pool) {
                const usage = pool.usage || {};
                const used = usage.used || 0;
                const max = usage.max || 0;
                const percent = max > 0 ? ((used / max) * 100).toFixed(1) + "%" : "-";
                return "<tr>" +
                    "<td>" + escapeHtml(pool.name) + "</td>" +
                    "<td>" + escapeHtml(pool.type) + "</td>" +
                    "<td>" + formatBytes(usage.used) + "</td>" +
                    "<td>" + formatBytes(usage.committed) + "</td>" +
                    "<td>" + formatBytes(usage.max) + "</td>" +
                    "<td>" + percent + "</td>" +
                    "</tr>";
            }).join("") +
            "</tbody></table></div></div>";

        document.getElementById("gc-btn").addEventListener("click", async function () {
            await fetchJson("/jmx-console/api/memory/gc", {method: "POST"});
            await renderMemory();
        });
        bindSortHeaders(panel, "memorySort", function () {
            renderMemory();
        });
        drawChart("memory-chart", [
            {color: "#2563eb", points: state.history.heapUsed},
            {color: "#d97706", points: state.history.nonHeapUsed}
        ]);
    }

    async function renderThreads() {
        const data = await fetchJson("/jmx-console/api/threads");
        pushPoint(state.history.threadCount, data.threadCount);

        const threads = sortItems((data.threads || []).slice(), state.threadsSort, threadSortValue);
        if (state.selectedThreadId == null && threads.length) {
            state.selectedThreadId = threads[0].id;
        }

        const panel = document.getElementById("tab-threads");
        panel.innerHTML =
            "<div class='grid-main threads-layout'>" +
            "<div class='panel'>" +
            "<h3>Threads</h3>" +
            "<div class='table-scroll'><table><thead><tr>" +
            "<th data-sort-key='name' class='" + sortHeaderClass(state.threadsSort, "name") + "'>Name</th>" +
            "<th data-sort-key='state' class='" + sortHeaderClass(state.threadsSort, "state") + "'>State</th>" +
            "<th data-sort-key='cpuTimeNs' class='" + sortHeaderClass(state.threadsSort, "cpuTimeNs") + "'>CPU ms</th>" +
            "<th data-sort-key='daemon' class='" + sortHeaderClass(state.threadsSort, "daemon") + "'>Daemon</th>" +
            "</tr></thead><tbody id='threads-table-body'></tbody></table></div>" +
            "</div>" +
            "<div class='panel'>" +
            "<h3>Thread Inspector</h3>" +
            "<div id='thread-detail' class='thread-detail mono'>Select a thread.</div>" +
            "</div>" +
            "</div>";

        const body = document.getElementById("threads-table-body");
        threads.slice(0, 300).forEach(function (thread) {
            const tr = document.createElement("tr");
            tr.innerHTML =
                "<td class='mono'>" + escapeHtml(thread.name) + "</td>" +
                "<td>" + escapeHtml(thread.state) + "</td>" +
                "<td>" + Math.round((thread.cpuTimeNs || 0) / 1000000) + "</td>" +
                "<td>" + (thread.daemon ? "yes" : "no") + "</td>";
            tr.style.cursor = "pointer";
            if (thread.id === state.selectedThreadId) {
                tr.classList.add("thread-row-selected");
            }
            tr.addEventListener("click", async function () {
                state.selectedThreadId = thread.id;
                body.querySelectorAll("tr").forEach(function (rowEl) {
                    rowEl.classList.remove("thread-row-selected");
                });
                tr.classList.add("thread-row-selected");
                const details = await fetchJson("/jmx-console/api/threads/" + state.selectedThreadId);
                renderThreadDetails(details);
            });
            body.appendChild(tr);
        });
        bindSortHeaders(panel, "threadsSort", function () {
            renderThreads();
        });

        if (state.selectedThreadId != null) {
            const details = await fetchJson("/jmx-console/api/threads/" + state.selectedThreadId);
            renderThreadDetails(details);
        }
    }

    function renderThreadDetails(thread) {
        const detail = document.getElementById("thread-detail");
        detail.textContent =
            "Name: " + thread.name + "\n" +
            "Id: " + thread.id + "\n" +
            "State: " + thread.state + "\n" +
            "CPU: " + Math.round((thread.cpuTimeNs || 0) / 1000000) + " ms\n" +
            "Blocked: " + thread.blockedCount + "\n" +
            "Waited: " + thread.waitedCount + "\n" +
            "Lock: " + (thread.lockName || "-") + "\n" +
            "\nStack trace:\n" +
            (thread.stackTrace || []).map(function (line) {
                return "  at " + line;
            }).join("\n");
    }

    async function renderClasses() {
        const data = await fetchJson("/jmx-console/api/classes");
        pushPoint(state.history.loadedClasses, data.loadedClassCount);

        const panel = document.getElementById("tab-classes");
        panel.innerHTML =
            "<div class='actions'><button id='classes-verbose-btn'>" + (data.verbose ? "Disable Verbose" : "Enable Verbose") + "</button><span class='muted'>Class loading verbose flag</span></div>" +
            "<div class='panel'><h3>Loaded Classes Timeline</h3><canvas id='classes-chart' class='chart'></canvas></div>" +
            "<div class='panel'><h3>Class Loading</h3><table><tbody>" +
            row("Loaded class count", data.loadedClassCount) +
            row("Total loaded", data.totalLoadedClassCount) +
            row("Unloaded", data.unloadedClassCount) +
            row("Verbose", data.verbose) +
            "</tbody></table></div>";

        document.getElementById("classes-verbose-btn").addEventListener("click", async function () {
            await fetchJson("/jmx-console/api/classes/verbose/" + (!data.verbose), {method: "POST"});
            await renderClasses();
        });

        drawChart("classes-chart", [{color: "#7c3aed", points: state.history.loadedClasses}]);
    }

    async function renderVmSummary() {
        const data = await fetchJson("/jmx-console/api/vm-summary");
        const runtime = data.runtime || {};
        const lines = [];
        lines.push("VM Summary");
        lines.push("==========");
        lines.push("JVM: " + runtime.vmName + " " + runtime.vmVersion);
        lines.push("Vendor: " + runtime.vmVendor);
        lines.push("OS: " + runtime.osName + " " + runtime.osVersion + " (" + runtime.osArch + ")");
        lines.push("PID: " + runtime.pid);
        lines.push("Uptime: " + formatUptime(runtime.uptimeMs));
        lines.push("");
        lines.push("Input Arguments:");
        (data.inputArguments || []).forEach(function (arg) {
            lines.push("  " + arg);
        });
        lines.push("");
        lines.push("Garbage Collectors:");
        (data.garbageCollectors || []).forEach(function (gc) {
            lines.push("  " + gc.name + " - count=" + gc.collectionCount + ", timeMs=" + gc.collectionTimeMs);
        });
        lines.push("");
        lines.push("System Properties:");
        Object.keys(data.systemProperties || {}).forEach(function (key) {
            lines.push("  " + key + "=" + data.systemProperties[key]);
        });
        lines.push("");
        lines.push("Environment variables:");
        Object.keys(data.environmentVariables || {}).forEach(function (key) {
            lines.push("  " + key + "=" + data.environmentVariables[key]);
        });
        lines.push("");
        lines.push("Spring Properties:");
        Object.keys(data.springProperties || {}).forEach(function (key) {
            lines.push("  " + key + "=" + data.springProperties[key]);
        });

        const panel = document.getElementById("tab-vm-summary");
        panel.innerHTML = "<div class='text-view mono' id='vm-summary-text'></div>";
        document.getElementById("vm-summary-text").textContent = lines.join("\n");
    }

    async function renderMBeans() {
        if (!state.mbeans) {
            state.mbeans = await fetchJson("/jmx-console/api/mbeans");
        }
        const panel = document.getElementById("tab-mbeans");
        panel.innerHTML =
            "<div class='mbeans-layout' id='mbeans-layout'>" +
            "<div class='panel mbeans-left' id='mbeans-left-panel'>" +
            "<div class='actions'><input id='mbean-filter' placeholder='Filter by ObjectName' value='" + escapeAttr(state.mbeanFilter) + "'></div>" +
            "<div id='mbeans-tree' class='mbeans-tree'></div>" +
            "</div>" +
            "<div id='mbeans-splitter' class='mbeans-splitter' role='separator' aria-orientation='vertical' aria-label='Resize MBeans panels'></div>" +
            "<div class='panel mbeans-right'>" +
            "<h3>MBean Details</h3>" +
            "<div id='mbean-details' class='thread-detail'>Select MBean node from the tree.</div>" +
            "</div>" +
            "</div>";

        const mbeansLeftPanel = document.getElementById("mbeans-left-panel");
        if (state.mbeansPaneWidthPx && mbeansLeftPanel) {
            mbeansLeftPanel.style.flex = "0 0 " + state.mbeansPaneWidthPx + "px";
        }
        initMBeansSplitter();

        document.getElementById("mbean-filter").addEventListener("input", function (event) {
            state.mbeanFilter = event.target.value;
            renderMBeans();
        });

        renderMBeansTree(state.mbeans && state.mbeans.domains ? state.mbeans.domains : {});
        if (state.selectedMBean) {
            await loadMBeanDetails(state.selectedMBean);
        }
    }

    function initMBeansSplitter() {
        const splitter = document.getElementById("mbeans-splitter");
        const leftPanel = document.getElementById("mbeans-left-panel");
        const layout = document.getElementById("mbeans-layout");
        if (!splitter || !leftPanel || !layout) {
            return;
        }

        splitter.addEventListener("mousedown", function (event) {
            event.preventDefault();
            const layoutRect = layout.getBoundingClientRect();
            const minLeft = 260;
            const minRight = 320;

            function onMouseMove(moveEvent) {
                const maxLeft = Math.max(minLeft, layoutRect.width - minRight - splitter.offsetWidth);
                const desired = moveEvent.clientX - layoutRect.left;
                const next = Math.min(Math.max(desired, minLeft), maxLeft);
                state.mbeansPaneWidthPx = Math.round(next);
                leftPanel.style.flex = "0 0 " + state.mbeansPaneWidthPx + "px";
            }

            function onMouseUp() {
                window.removeEventListener("mousemove", onMouseMove);
                window.removeEventListener("mouseup", onMouseUp);
            }

            window.addEventListener("mousemove", onMouseMove);
            window.addEventListener("mouseup", onMouseUp);
        });
    }

    function renderMBeansTree(domains) {
        const treeRoot = document.getElementById("mbeans-tree");
        treeRoot.innerHTML = "";
        const filter = (state.mbeanFilter || "").toLowerCase();

        Object.keys(domains).sort().forEach(function (domain) {
            const canonicalNames = (domains[domain] || []).filter(function (name) {
                return !filter || name.toLowerCase().indexOf(filter) >= 0;
            });
            if (!canonicalNames.length) {
                return;
            }
            const domainNode = createTreeNode(domain, "domain:" + domain, true);
            const tree = buildObjectNameTree(canonicalNames);
            renderObjectTreeChildren(tree, domainNode.children);
            treeRoot.appendChild(domainNode.root);
        });
    }

    function buildObjectNameTree(canonicalNames) {
        const root = {};
        canonicalNames.forEach(function (canonical) {
            const idx = canonical.indexOf(":");
            const props = idx >= 0 ? canonical.substring(idx + 1).split(",") : [];
            let cursor = root;
            props.forEach(function (part) {
                if (!cursor[part]) {
                    cursor[part] = {__children: {}};
                }
                cursor = cursor[part].__children;
            });
            cursor.__leaf = canonical;
        });
        return root;
    }

    function renderObjectTreeChildren(tree, container) {
        Object.keys(tree).sort().forEach(function (key) {
            if (key === "__leaf") {
                const leaf = document.createElement("button");
                leaf.className = "tree-select" + (state.selectedMBean === tree.__leaf ? " active" : "");
                leaf.textContent = tree.__leaf;
                leaf.addEventListener("click", function () {
                    state.selectedMBean = tree.__leaf;
                    loadMBeanDetails(tree.__leaf).then(function () {
                        renderMBeans();
                    });
                });
                container.appendChild(leaf);
                return;
            }
            const node = createTreeNode(key, "node:" + key + ":" + Math.random(), false);
            renderObjectTreeChildren(tree[key].__children, node.children);
            container.appendChild(node.root);
        });
    }

    function createTreeNode(label, key, openByDefault) {
        const root = document.createElement("div");
        root.className = "tree-node";
        const rowNode = document.createElement("div");
        rowNode.className = "tree-row";
        const children = document.createElement("div");
        const toggle = document.createElement("button");
        toggle.className = "tree-toggle";
        toggle.textContent = state.mbeanExpanded[key] || openByDefault ? "-" : "+";
        children.className = "tree-children" + (state.mbeanExpanded[key] || openByDefault ? " open" : "");
        toggle.addEventListener("click", function () {
            const open = !children.classList.contains("open");
            children.classList.toggle("open", open);
            state.mbeanExpanded[key] = open;
            toggle.textContent = open ? "-" : "+";
        });
        const name = document.createElement("span");
        name.textContent = label;
        rowNode.appendChild(toggle);
        rowNode.appendChild(name);
        root.appendChild(rowNode);
        root.appendChild(children);
        return {root: root, children: children};
    }

    async function loadMBeanDetails(objectName) {
        const details = await fetchJson("/jmx-console/api/mbeans/" + encodeURIComponent(objectName));
        const target = document.getElementById("mbean-details");
        target.innerHTML = "";

        const header = document.createElement("div");
        header.className = "mono";
        header.textContent = details.objectName + "\n" + details.className;
        target.appendChild(header);

        const attrsTitle = document.createElement("h4");
        attrsTitle.textContent = "Attributes";
        target.appendChild(attrsTitle);
        target.appendChild(renderAttributesTable(objectName, details.attributes || []));

        const opsTitle = document.createElement("h4");
        opsTitle.textContent = "Operations";
        target.appendChild(opsTitle);
        target.appendChild(renderOperations(objectName, details.operations || []));

        const notifications = document.createElement("div");
        notifications.innerHTML = "<h4>Notifications</h4>";
        const notifTable = document.createElement("table");
        notifTable.innerHTML = "<thead><tr><th>Name</th><th>Description</th><th>Types</th></tr></thead><tbody>" +
            (details.notifications || []).map(function (n) {
                return "<tr><td>" + escapeHtml(n.name) + "</td><td>" + escapeHtml(n.description) + "</td><td>" + escapeHtml((n.notifTypes || []).join(", ")) + "</td></tr>";
            }).join("") +
            "</tbody>";
        notifications.appendChild(notifTable);
        target.appendChild(notifications);
    }

    function renderAttributesTable(objectName, attrs) {
        const wrap = document.createElement("div");
        wrap.className = "table-scroll";
        const table = document.createElement("table");
        table.innerHTML = "<thead><tr><th>Name</th><th>Type</th><th>Value</th><th>Write</th></tr></thead>";
        const body = document.createElement("tbody");
        attrs.forEach(function (attr) {
            const tr = document.createElement("tr");
            tr.innerHTML = "<td class='mono'></td><td class='mono'></td><td></td><td></td>";
            tr.children[0].textContent = attr.name;
            tr.children[1].textContent = attr.type;
            tr.children[2].textContent = pretty(attr.value);
            if (attr.writable) {
                const input = document.createElement("textarea");
                input.rows = 2;
                input.value = pretty(attr.value);
                const save = document.createElement("button");
                save.textContent = "Set";
                save.addEventListener("click", async function () {
                    await fetchJson("/jmx-console/api/mbeans/" + encodeURIComponent(objectName) + "/attributes/" + encodeURIComponent(attr.name), {
                        method: "POST",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({value: parseMaybeJson(input.value), type: attr.type})
                    });
                    await loadMBeanDetails(objectName);
                });
                tr.children[3].appendChild(input);
                tr.children[3].appendChild(save);
            } else {
                tr.children[3].textContent = "-";
            }
            body.appendChild(tr);
        });
        table.appendChild(body);
        wrap.appendChild(table);
        return wrap;
    }

    function renderOperations(objectName, operations) {
        const wrap = document.createElement("div");
        operations.forEach(function (op) {
            const box = document.createElement("div");
            box.className = "panel";
            box.style.marginBottom = "8px";
            const signature = (op.parameters || []).map(function (p) {
                return p.type + " " + p.name;
            }).join(", ");
            box.innerHTML = "<div class='mono'>" + escapeHtml(op.returnType + " " + op.name + "(" + signature + ")") + "</div>";

            const argInputs = [];
            (op.parameters || []).forEach(function (param) {
                const rowBox = document.createElement("div");
                rowBox.className = "actions";
                const label = document.createElement("span");
                label.className = "mono";
                label.textContent = param.name + " (" + param.type + ")";
                const input = document.createElement("input");
                rowBox.appendChild(label);
                rowBox.appendChild(input);
                box.appendChild(rowBox);
                argInputs.push({input: input, type: param.type});
            });

            const invoke = document.createElement("button");
            invoke.textContent = "Invoke";
            const result = document.createElement("pre");
            invoke.addEventListener("click", async function () {
                const args = argInputs.map(function (a) { return parseMaybeJson(a.input.value); });
                const signatureTypes = argInputs.map(function (a) { return a.type; });
                const response = await fetchJson("/jmx-console/api/mbeans/" + encodeURIComponent(objectName) + "/operations/" + encodeURIComponent(op.name), {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({arguments: args, signature: signatureTypes})
                });
                result.textContent = pretty(response.value);
            });
            box.appendChild(invoke);
            box.appendChild(result);
            wrap.appendChild(box);
        });
        return wrap;
    }

    function memoryPanel(title, usage) {
        const used = usage && usage.used ? usage.used : 0;
        const committed = usage && usage.committed ? usage.committed : 0;
        const max = usage && usage.max ? usage.max : 0;
        const pct = max > 0 ? ((used / max) * 100).toFixed(1) : "-";
        return "<div class='panel'><h3>" + escapeHtml(title) + "</h3><table><tbody>" +
            row("Used", formatBytes(used)) +
            row("Committed", formatBytes(committed)) +
            row("Max", formatBytes(max)) +
            row("Usage", pct === "-" ? "-" : pct + "%") +
            "</tbody></table></div>";
    }

    function pushPoint(series, value) {
        const point = Number(value);
        series.push(Number.isFinite(point) ? point : 0);
        while (series.length > state.maxHistoryPoints) {
            series.shift();
        }
    }

    function trimAllHistory() {
        Object.keys(state.history).forEach(function (key) {
            const series = state.history[key];
            while (series.length > state.maxHistoryPoints) {
                series.shift();
            }
        });
    }

    function bindSortHeaders(root, sortStateKey, rerender) {
        root.querySelectorAll("th[data-sort-key]").forEach(function (th) {
            th.addEventListener("click", function () {
                const key = th.dataset.sortKey;
                const current = state[sortStateKey];
                if (current.key === key) {
                    current.direction = current.direction === "asc" ? "desc" : "asc";
                } else {
                    current.key = key;
                    current.direction = "asc";
                }
                rerender();
            });
        });
    }

    function sortHeaderClass(sortState, key) {
        if (sortState.key !== key) {
            return "";
        }
        return sortState.direction === "asc" ? "sort-asc" : "sort-desc";
    }

    function sortItems(items, sortState, extractor) {
        return items.sort(function (a, b) {
            const left = extractor(a, sortState.key);
            const right = extractor(b, sortState.key);
            const normalizedLeft = normalizeSortValue(left);
            const normalizedRight = normalizeSortValue(right);
            let result = 0;
            if (normalizedLeft < normalizedRight) {
                result = -1;
            } else if (normalizedLeft > normalizedRight) {
                result = 1;
            }
            return sortState.direction === "asc" ? result : -result;
        });
    }

    function normalizeSortValue(value) {
        if (typeof value === "number") {
            return value;
        }
        if (typeof value === "boolean") {
            return value ? 1 : 0;
        }
        if (value == null) {
            return "";
        }
        return String(value).toLowerCase();
    }

    function threadSortValue(thread, key) {
        if (key === "cpuTimeNs") {
            return Number(thread.cpuTimeNs || 0);
        }
        if (key === "daemon") {
            return Boolean(thread.daemon);
        }
        return thread[key];
    }

    function poolSortValue(pool, key) {
        const usage = pool.usage || {};
        if (key === "used" || key === "committed" || key === "max") {
            return Number(usage[key] || 0);
        }
        if (key === "usedPercent") {
            const used = Number(usage.used || 0);
            const max = Number(usage.max || 0);
            return max > 0 ? (used / max) * 100 : -1;
        }
        return pool[key];
    }

    function drawChart(canvasId, series) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(300, Math.floor(rect.width));
        canvas.height = 150;

        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = "#e5e7eb";
        for (let i = 0; i < 5; i++) {
            const y = (canvas.height / 4) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }

        let max = 1;
        series.forEach(function (line) {
            line.points.forEach(function (v) {
                max = Math.max(max, v);
            });
        });

        series.forEach(function (line) {
            ctx.strokeStyle = line.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            line.points.forEach(function (value, index) {
                const x = line.points.length > 1 ? (index / (line.points.length - 1)) * canvas.width : 0;
                const y = canvas.height - (value / max) * (canvas.height - 6) - 3;
                if (index === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            });
            ctx.stroke();
        });
    }

    function row(name, value) {
        return "<tr><th>" + escapeHtml(name) + "</th><td>" + escapeHtml(String(value == null ? "-" : value)) + "</td></tr>";
    }

    function kpi(name, value) {
        return "<div class='kpi'><div class='kpi-label'>" + escapeHtml(name) + "</div><div class='kpi-value'>" + escapeHtml(String(value == null ? "-" : value)) + "</div></div>";
    }

    function formatBytes(bytes) {
        if (bytes == null || bytes < 0) {
            return "-";
        }
        const units = ["B", "KB", "MB", "GB", "TB"];
        let value = bytes;
        let unitIndex = 0;
        while (value >= 1024 && unitIndex < units.length - 1) {
            value = value / 1024;
            unitIndex++;
        }
        return value.toFixed(unitIndex === 0 ? 0 : 1) + " " + units[unitIndex];
    }

    function formatPercent(value) {
        if (value == null || value < 0) {
            return "-";
        }
        return (value * 100).toFixed(1) + "%";
    }

    function formatUptime(ms) {
        if (!ms) {
            return "-";
        }
        const totalSeconds = Math.floor(ms / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        return hours + "h " + minutes + "m " + seconds + "s";
    }

    function pretty(value) {
        if (typeof value === "string") {
            return value;
        }
        return JSON.stringify(value, null, 2);
    }

    function parseMaybeJson(value) {
        if (value == null || String(value).trim() === "") {
            return null;
        }
        try {
            return JSON.parse(value);
        } catch (e) {
            return value;
        }
    }

    async function fetchJson(url, options) {
        const response = await fetch(url, options || {});
        if (!response.ok) {
            throw new Error("Request failed: " + response.status + " " + response.statusText);
        }
        return response.json();
    }

    function escapeHtml(value) {
        if (value == null) {
            return "";
        }
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function escapeAttr(value) {
        return escapeHtml(value).replace(/`/g, "");
    }

    setActiveTab(resolveTabFromLocation(), {updateHistory: false});
})();

