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
        selectedThreadName: null,
        threadsSort: {key: "cpuTimeNs", direction: "desc"},
        memorySort: {key: "used", direction: "desc"},
        selectedMBean: null,
        mbeans: null,
        mbeansPaneWidthPx: null,
        mbeansDetailsHeightPx: null,
        mbeansDetailsRatio: 0.6,
        mbeansRightResizeHandler: null,
        mbeanEvalExpression: "bean.toString()",
        mbeanEvalResult: "-",
        mbeanEvalEditor: null,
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
        state.selectedMBean = resolveMBeanFromLocation();
        state.selectedThreadName = resolveThreadFromLocation();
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
        if (tab === "mbeans") {
            const locationBean = resolveMBeanFromLocation();
            if (locationBean) {
                state.selectedMBean = locationBean;
            }
        }
        if (tab === "threads") {
            const locationThread = resolveThreadFromLocation();
            if (locationThread) {
                state.selectedThreadName = locationThread;
                state.selectedThreadId = null;
            }
        }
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
        let targetUrl = "/jmx-console/" + tabName;
        if (tabName === "mbeans" && state.selectedMBean) {
            targetUrl += "?bean=" + encodeURIComponent(state.selectedMBean);
        } else if (tabName === "threads" && state.selectedThreadName) {
            targetUrl += "?thread=" + encodeURIComponent(state.selectedThreadName);
        }
        if (window.location.pathname + window.location.search !== targetUrl) {
            window.history.pushState({tab: tabName}, "", targetUrl);
        }
    }

    function updateLocationForThread(threadName) {
        state.selectedThreadName = threadName;
        const targetUrl = "/jmx-console/threads?thread=" + encodeURIComponent(threadName);
        if (window.location.pathname + window.location.search !== targetUrl) {
            window.history.pushState({tab: "threads", thread: threadName}, "", targetUrl);
        }
    }

    function updateLocationForMBean(beanName) {
        state.selectedMBean = beanName;
        const targetUrl = buildLocationForTab("mbeans", beanName);
        if (window.location.pathname + window.location.search !== targetUrl) {
            window.history.pushState({tab: "mbeans", bean: beanName}, "", targetUrl);
        }
    }

    function buildLocationForTab(tabName, beanName) {
        const basePath = "/jmx-console/" + tabName;
        if (tabName === "mbeans" && beanName) {
            return basePath + "?bean=" + encodeURIComponent(beanName);
        }
        return basePath;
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

    function resolveMBeanFromLocation() {
        const params = new URLSearchParams(window.location.search || "");
        const bean = params.get("bean");
        return bean ? bean : null;
    }

    function resolveThreadFromLocation() {
        const params = new URLSearchParams(window.location.search || "");
        const thread = params.get("thread");
        return thread ? thread : null;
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

        // Resolve selectedThreadId from URL-provided name
        if (state.selectedThreadName && state.selectedThreadId == null) {
            const found = threads.find(function (t) { return t.name === state.selectedThreadName; });
            if (found) {
                state.selectedThreadId = found.id;
            }
        }
        if (state.selectedThreadId == null && threads.length) {
            state.selectedThreadId = threads[0].id;
            state.selectedThreadName = threads[0].name;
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
            "<h3 class='threads-inspector-header'>Thread Inspector</h3>" +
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
                state.selectedThreadName = thread.name;
                updateLocationForThread(thread.name);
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

        // Thread Dump button
        const inspector = document.querySelector(".threads-inspector-header");
        if (inspector) {
            let btn = document.getElementById("thread-dump-btn");
            if (!btn) {
                btn = document.createElement("button");
                btn.id = "thread-dump-btn";
                btn.type = "button";
                btn.textContent = "Thread Dump";
                inspector.appendChild(btn);
            }
            btn.onclick = function () {
                const url = "/jmx-console/api/threads/" + thread.id + "/dump";
                const a = document.createElement("a");
                a.href = url;
                a.download = "";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            };
        }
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
        if (!state.selectedMBean) {
            state.selectedMBean = resolveMBeanFromLocation();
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
            "<div class='mbeans-right-layout' id='mbeans-right-layout'>" +
            "<div class='mbeans-details-pane' id='mbeans-details-pane'>" +
            "<h3>MBean Details</h3>" +
            "<div id='mbean-details' class='thread-detail'>Select MBean node from the tree.</div>" +
            "</div>" +
            "<div id='mbeans-right-splitter' class='mbeans-right-splitter' role='separator' aria-orientation='horizontal' aria-label='Resize MBean details and expression panes'></div>" +
            "<div class='mbeans-eval-pane'>" +
            "<h3>Evaluate Expression</h3>" +
            "<div class='mbeans-eval-toolbar'><button id='mbean-eval-run-btn' type='button'>Run</button></div>" +
            "<div class='mbeans-eval-editor-wrap'><textarea id='mbean-eval-editor'></textarea></div>" +
            "<div id='mbean-eval-result' class='mbeans-eval-result mono'></div>" +
            "</div>" +
            "</div>" +
            "</div>" +
            "</div>";

        const mbeansLeftPanel = document.getElementById("mbeans-left-panel");
        if (state.mbeansPaneWidthPx && mbeansLeftPanel) {
            mbeansLeftPanel.style.flex = "0 0 " + state.mbeansPaneWidthPx + "px";
        }
        initMBeansSplitter();
        initMBeansRightSplitter();
        initMBeanEvalEditor();
        setMBeanEvalResult(state.mbeanEvalResult);
        document.getElementById("mbean-eval-run-btn").addEventListener("click", runMBeanExpression);

        const mbeanNames = flattenMBeanNames(state.mbeans && state.mbeans.domains ? state.mbeans.domains : {});
        document.getElementById("mbean-filter").addEventListener("input", function (event) {
            state.mbeanFilter = event.target.value;
            renderMBeansList(mbeanNames);
        });

        renderMBeansList(mbeanNames);
        if (state.selectedMBean) {
            await loadMBeanDetails(state.selectedMBean);
        }
    }

    function renderMBeansList(canonicalNames) {
        const listRoot = document.getElementById("mbeans-tree");
        listRoot.innerHTML = "";
        const filter = (state.mbeanFilter || "").toLowerCase();

        canonicalNames.filter(function (name) {
            return !filter || name.toLowerCase().indexOf(filter) >= 0;
        }).forEach(function (canonicalName) {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "mbeans-list-item" + (state.selectedMBean === canonicalName ? " active" : "");
            item.textContent = canonicalName;
            item.addEventListener("click", function () {
                updateLocationForMBean(canonicalName);
                renderMBeansList(canonicalNames);
                loadMBeanDetails(canonicalName);
            });
            listRoot.appendChild(item);
        });
    }

    function flattenMBeanNames(domains) {
        const names = [];
        Object.keys(domains || {}).forEach(function (domain) {
            (domains[domain] || []).forEach(function (name) {
                names.push(name);
            });
        });
        names.sort(function (a, b) {
            return a.localeCompare(b);
        });
        return names;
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

    function initMBeansRightSplitter() {
        const splitter = document.getElementById("mbeans-right-splitter");
        const detailsPane = document.getElementById("mbeans-details-pane");
        const rightLayout = document.getElementById("mbeans-right-layout");
        if (!splitter || !detailsPane || !rightLayout) {
            return;
        }

        const minTop = 120;
        const minBottom = 72;

        function clampTopHeight(desiredTop, layoutHeight) {
            const maxTop = Math.max(minTop, layoutHeight - minBottom - splitter.offsetHeight);
            return Math.min(Math.max(desiredTop, minTop), maxTop);
        }

        function applyTopHeight(px) {
            const layoutHeight = rightLayout.clientHeight;
            if (layoutHeight <= 0) {
                return;
            }
            const next = clampTopHeight(Math.round(px), layoutHeight);
            state.mbeansDetailsHeightPx = next;
            state.mbeansDetailsRatio = next / layoutHeight;
            detailsPane.style.flex = "0 0 " + next + "px";
            if (state.mbeanEvalEditor && typeof state.mbeanEvalEditor.refresh === "function") {
                state.mbeanEvalEditor.refresh();
            }
        }

        if (state.mbeansDetailsHeightPx) {
            applyTopHeight(state.mbeansDetailsHeightPx);
        } else {
            const ratio = state.mbeansDetailsRatio || 0.6;
            applyTopHeight(rightLayout.clientHeight * ratio);
        }

        if (state.mbeansRightResizeHandler) {
            window.removeEventListener("resize", state.mbeansRightResizeHandler);
        }
        state.mbeansRightResizeHandler = function () {
            const ratio = state.mbeansDetailsRatio || 0.6;
            applyTopHeight(rightLayout.clientHeight * ratio);
        };
        window.addEventListener("resize", state.mbeansRightResizeHandler);

        splitter.addEventListener("mousedown", function (event) {
            event.preventDefault();
            const layoutRect = rightLayout.getBoundingClientRect();

            function onMouseMove(moveEvent) {
                const desired = moveEvent.clientY - layoutRect.top;
                applyTopHeight(Math.min(Math.max(desired, minTop), layoutRect.height - minBottom - splitter.offsetHeight));
            }

            function onMouseUp() {
                window.removeEventListener("mousemove", onMouseMove);
                window.removeEventListener("mouseup", onMouseUp);
            }

            window.addEventListener("mousemove", onMouseMove);
            window.addEventListener("mouseup", onMouseUp);
        });
    }

    function initMBeanEvalEditor() {
        const textArea = document.getElementById("mbean-eval-editor");
        if (!textArea) {
            return;
        }

        if (window.CodeMirror && window.CodeMirror.fromTextArea) {
            const editor = window.CodeMirror.fromTextArea(textArea, {
                mode: "text/x-groovy",
                theme: "dracula",
                lineNumbers: true,
                indentUnit: 4,
                tabSize: 4,
                viewportMargin: Infinity
            });
            editor.setValue(state.mbeanEvalExpression || "bean.toString()");
            editor.on("change", function (instance) {
                state.mbeanEvalExpression = instance.getValue();
            });
            state.mbeanEvalEditor = editor;
            setTimeout(function () {
                editor.refresh();
            }, 0);
        } else {
            textArea.value = state.mbeanEvalExpression || "bean.toString()";
            textArea.addEventListener("input", function () {
                state.mbeanEvalExpression = textArea.value;
            });
            state.mbeanEvalEditor = null;
        }
    }

    function getMBeanEvalExpression() {
        if (state.mbeanEvalEditor && typeof state.mbeanEvalEditor.getValue === "function") {
            return state.mbeanEvalEditor.getValue();
        }
        const textArea = document.getElementById("mbean-eval-editor");
        return textArea ? textArea.value : state.mbeanEvalExpression;
    }

    function setMBeanEvalResult(text) {
        state.mbeanEvalResult = text == null ? "" : String(text);
        const resultNode = document.getElementById("mbean-eval-result");
        if (resultNode) {
            resultNode.textContent = state.mbeanEvalResult;
        }
    }

    async function runMBeanExpression() {
        if (!state.selectedMBean) {
            setMBeanEvalResult("Select an MBean first.");
            return;
        }
        const expression = getMBeanEvalExpression();
        state.mbeanEvalExpression = expression;
        if (!expression || !expression.trim()) {
            setMBeanEvalResult("Expression is empty.");
            return;
        }

        try {
            const response = await fetchJson("/jmx-console/api/mbeans/" + encodeURIComponent(state.selectedMBean) + "/evaluate", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({expression: expression})
            });
            if (response.error) {
                setMBeanEvalResult("Error: " + response.error);
            } else {
                setMBeanEvalResult(response.result == null ? "null" : response.result);
            }
        } catch (error) {
            setMBeanEvalResult("Error: " + error.message);
        }
    }


    async function loadMBeanDetails(objectName) {
        const details = await fetchJson("/jmx-console/api/mbeans/" + encodeURIComponent(objectName));
        const target = document.getElementById("mbean-details");
        target.innerHTML = "";

        const header = document.createElement("div");
        header.className = "mono";
        header.textContent = details.objectName + "\n" + details.className;
        target.appendChild(header);

        const attributes = details.attributes || [];
        if (attributes.length > 0) {
            const attrsTitle = document.createElement("h4");
            attrsTitle.textContent = "Attributes";
            target.appendChild(attrsTitle);
            target.appendChild(renderAttributesTable(attributes));
        }

        const operations = details.operations || [];
        if (operations.length > 0) {
            const opsTitle = document.createElement("h4");
            opsTitle.textContent = "Operations";
            target.appendChild(opsTitle);
            target.appendChild(renderOperations(operations));
        }

        const notificationsList = details.notifications || [];
        if (notificationsList.length > 0) {
            const notifications = document.createElement("div");
            notifications.innerHTML = "<h4>Notifications</h4>";
            const notifTable = document.createElement("table");
            notifTable.innerHTML = "<thead><tr><th>Name</th><th>Description</th><th>Types</th></tr></thead><tbody>" +
                notificationsList.map(function (n) {
                    return "<tr><td>" + escapeHtml(n.name) + "</td><td>" + escapeHtml(n.description) + "</td><td>" + escapeHtml((n.notifTypes || []).join(", ")) + "</td></tr>";
                }).join("") +
                "</tbody>";
            notifications.appendChild(notifTable);
            target.appendChild(notifications);
        }
    }

    function renderAttributesTable(attrs) {
        const wrap = document.createElement("div");
        wrap.className = "table-scroll mbean-attributes-wrap";
        const table = document.createElement("table");
        table.className = "mbean-attributes-table";
        table.innerHTML = "<thead><tr><th>Name</th><th>Type</th><th>Value</th><th>Writable</th></tr></thead>";
        const body = document.createElement("tbody");
        attrs.forEach(function (attr) {
            const tr = document.createElement("tr");
            tr.innerHTML = "<td class='mono'></td><td class='mono'></td><td></td><td></td>";
            tr.children[0].textContent = attr.name;
            tr.children[1].textContent = attr.type;
            tr.children[2].textContent = pretty(attr.value);
            tr.children[3].innerHTML = attr.writable ? "&#10003;" : "&ndash;";
            body.appendChild(tr);
        });
        table.appendChild(body);
        wrap.appendChild(table);
        return wrap;
    }

    function renderOperations(operations) {
        const wrap = document.createElement("div");
        operations.forEach(function (op) {
            const box = document.createElement("div");
            box.className = "panel";
            box.style.marginBottom = "8px";
            const signature = (op.parameters || []).map(function (p) {
                return p.type + " " + p.name;
            }).join(", ");
            const signatureNode = document.createElement("div");
            signatureNode.className = "mono";
            signatureNode.textContent = op.returnType + " " + op.name + "(" + signature + ")";
            box.appendChild(signatureNode);

            const description = op.description == null ? "" : String(op.description).trim();
            if (description) {
                const descriptionNode = document.createElement("div");
                descriptionNode.className = "muted";
                descriptionNode.textContent = description;
                box.appendChild(descriptionNode);
            }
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

