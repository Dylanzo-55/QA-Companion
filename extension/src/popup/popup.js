let state;

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function send(type, data = {}) { return chrome.runtime.sendMessage({ type, ...data }); }

function cases() { return [...new Set(state.plan.map((row) => row.testCase).filter(Boolean))]; }
function rowsForCase() { return state.plan.filter((row) => row.testCase === state.selectedCase).sort((a,b) => Number(a.stepNo) - Number(b.stepNo)); }

function eventsForCurrentStep() {
  if (!state.stepStartedAt) return state.events;
  return state.events.filter((event) => !event.recordedAt || event.recordedAt >= state.stepStartedAt);
}

function typedTextForStep(step) {
  const suppliedInput = String(step.input || "").trim();
  if (suppliedInput && suppliedInput !== "[masked]") return suppliedInput;
  const action = String(step.action || "");
  const match = action.match(/\b(?:enter|type|write)\s+(?:the\s+)?(?:word\s+)?["']?([^"'.]+?)["']?\s*$/i);
  return match ? match[1].trim() : "";
}

function stepIsComplete(step) {
  if (!step) return false;
  const events = eventsForCurrentStep();
  const action = String(step.action || "").toLowerCase();
  if (/\b(?:enter|type|write)\b/.test(action)) {
    const expected = typedTextForStep(step).toLowerCase();
    return events.some((event) => event.kind === "input" && (!expected || String(event.value || "").toLowerCase().includes(expected)));
  }
  if (/\b(?:highlight|hightlight|select)\b/.test(action)) {
    return events.some((event) => event.kind === "selection" && String(event.selectedText || "").trim());
  }
  if (/\bclick\b/.test(action)) {
    const configuredTarget = String(step.target || "").trim();
    const target = /word for the web editor/i.test(configuredTarget)
      ? action.replace(/^.*?click\s+/i, "")
      : (configuredTarget || action.replace(/^.*?click\s+/i, ""));
    const normalizedTarget = target.toLowerCase().trim();
    const terms = normalizedTarget.split(/\s+/).filter((term) => term.length > 2);
    return events.some((event) => event.kind === "click" && terms.some((term) => String(event.target?.text || "").toLowerCase().includes(term)));
  }
  return events.length > 0;
}

function cleanHeader(value) { return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function firstIndex(headers, names) { return names.map((name) => headers.indexOf(name)).find((index) => index >= 0); }

function matrixToPlan(matrix) {
  const nonEmpty = matrix.map((row) => row.map((cell) => String(cell ?? "").trim()));
  const headerIndex = nonEmpty.findIndex((row) => {
    const headers = row.map(cleanHeader);
    return headers.includes("system") && (headers.includes("action") || headers.includes("steps"));
  });
  if (headerIndex < 0) return [];

  const headers = nonEmpty[headerIndex].map(cleanHeader);
  const structured = headers.includes("testcase") || headers.includes("stepno") || headers.includes("expectedresult");
  const scenario = nonEmpty.slice(0, headerIndex).flat().filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "Imported Word test";
  const index = (...names) => firstIndex(headers, names);
  const wordStyleLayout = !structured && headers[0] === "test" && headers[1] === "step" && headers[2] === "system" && headers[3] === "steps";
  const columns = structured
    ? { testCase:index("testcase","case","testid"), system:index("system","systemname"), stepNo:index("stepno","step","stepnumber"), action:index("action","instruction","steps"), target:index("target","element"), input:index("input","value","testdata"), expectedResult:index("expectedresult","expected","result","comments") }
    : wordStyleLayout
      ? { testCase:undefined, system:1, stepNo:0, action:2, target:undefined, input:undefined, expectedResult:index("comments","expectedresult","expected") }
      : { testCase:undefined, system:index("system"), stepNo:index("test","step","stepno"), action:index("steps","action","instruction"), target:undefined, input:undefined, expectedResult:index("comments","expectedresult","expected") };

  return nonEmpty.slice(headerIndex + 1).map((cells, rowOffset) => {
    const firstNumeric = cells.findIndex((cell) => /^\d+$/.test(cell));
    const stepNo = columns.stepNo === undefined ? (firstNumeric >= 0 ? cells[firstNumeric] : rowOffset + 1) : cells[columns.stepNo];
    const system = columns.system === undefined ? "" : cells[columns.system];
    const action = columns.action === undefined ? "" : cells[columns.action];
    if (!system && !action && !stepNo) return null;
    return {
      testCase: columns.testCase === undefined ? scenario : (cells[columns.testCase] || scenario),
      system: system || "Word for the web",
      stepNo: stepNo || rowOffset + 1,
      action,
      target: columns.target === undefined ? "Word for the web editor" : cells[columns.target],
      input: columns.input === undefined ? "" : cells[columns.input],
      expectedResult: columns.expectedResult === undefined ? "" : cells[columns.expectedResult]
    };
  }).filter(Boolean).filter((row) => row.action || row.system);
}

function render() {
  const rows = rowsForCase();
  const current = rows[state.currentStep];
  const complete = stepIsComplete(current);
  $("planStatus").textContent = state.plan.length ? `${state.plan.length} steps loaded` : "No plan loaded";
  $("stepCounter").textContent = rows.length ? `${state.currentStep + 1} / ${rows.length}` : "0 / 0";
  $("eventCount").textContent = `${state.events.length} event${state.events.length === 1 ? "" : "s"}`;
  $("monitorButton").textContent = state.testComplete ? "Test completed" : (state.monitoring ? "Stop monitoring" : "Start monitoring");
  $("monitorButton").classList.toggle("active", state.monitoring);
  $("monitorButton").disabled = state.testComplete;
  $("completionBanner").hidden = !state.testComplete;
  $("previousButton").disabled = !rows.length || state.currentStep === 0;
  $("completeButton").disabled = !current || !complete;
  $("stepView").className = current ? "step-view" : "step-view empty";
  $("stepView").innerHTML = current ? `<div class="step-label">${escapeHtml(current.system)} · Step ${escapeHtml(current.stepNo)}</div><div class="step-action">${escapeHtml(current.action || "Perform this step")}</div><div class="step-row"><strong>Target:</strong> ${escapeHtml(current.target || "—")}</div><div class="step-row"><strong>Input:</strong> ${escapeHtml(current.input || "—")}</div><div class="step-row"><strong>Expected:</strong> ${escapeHtml(current.expectedResult || "—")}</div><div class="step-status ${complete ? "complete" : ""}">${complete ? "Action detected — you can continue." : "Complete the required action before continuing."}</div>` : "Import a plan and select a test case to begin.";
  $("eventList").innerHTML = state.events.slice(-20).reverse().map((event) => `<div class="event"><b>${escapeHtml(event.kind)}</b> · ${escapeHtml(event.selectedText || event.target?.text || event.target?.selector || "unknown target")}</div>`).join("") || '<div class="event">No browser activity recorded yet.</div>';
}

function parseDelimited(text) {
  const delimiter = text.includes("\t") ? "\t" : ",";
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const parse = (line) => line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));
  const headers = parse(lines.shift()).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const index = (...names) => names.map((name) => headers.indexOf(name)).find((n) => n >= 0);
  const col = { testCase:index("testcase","case","testid"), system:index("system","systemname"), stepNo:index("stepno","step","stepnumber"), action:index("action","instruction"), target:index("target","element"), input:index("input","value","testdata"), expectedResult:index("expectedresult","expected","result") };
  return lines.map((line) => { const cells = parse(line); return Object.fromEntries(Object.entries(col).map(([key, i]) => [key, i === undefined ? "" : cells[i] || ""])); }).filter((row) => row.testCase || row.action);
}

$("fileInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const parsed = file.name.toLowerCase().endsWith(".xlsx")
      ? matrixToPlan(await window.parseXlsxFile(file))
      : parseDelimited(await file.text());
    if (!parsed.length) throw new Error("No usable test steps were found.");
    state.plan = parsed; state.selectedCase = cases()[0] || ""; state.currentStep = 0; state.stepStartedAt = new Date().toISOString(); state.testComplete = false; state.completionAt = null;
    await chrome.storage.local.set({ qaState: state }); render(); populateCases();
  } catch (error) {
    $("planStatus").textContent = error.message || "Could not import the file";
  }
});

function populateCases() {
  const select = $("caseSelect"); const values = cases(); select.disabled = !values.length;
  select.innerHTML = values.map((value) => `<option>${escapeHtml(value)}</option>`).join("") || "<option>No test cases</option>";
  if (state.selectedCase) select.value = state.selectedCase;
}

$("caseSelect").addEventListener("change", async (event) => { state.selectedCase = event.target.value; state.currentStep = 0; state.stepStartedAt = new Date().toISOString(); state.testComplete = false; state.completionAt = null; await chrome.storage.local.set({ qaState: state }); render(); });
$("monitorButton").addEventListener("click", async () => { state = await send("set-monitoring", { enabled: !state.monitoring }); render(); });
$("clearButton").addEventListener("click", async () => { state = await send("clear-events"); render(); });
$("previousButton").addEventListener("click", async () => { state = await send("set-step", { step: Math.max(0, state.currentStep - 1) }); render(); });
$("completeButton").addEventListener("click", async () => { const max = rowsForCase().length - 1; state = state.currentStep >= max ? await send("complete-test") : await send("set-step", { step: state.currentStep + 1 }); render(); });

(async () => { state = await send("get-state"); populateCases(); render(); setInterval(async () => { state = await send("get-state"); render(); }, 1000); })();
