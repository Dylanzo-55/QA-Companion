let state;

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function send(type, data = {}) { return chrome.runtime.sendMessage({ type, ...data }); }

function cases() { return [...new Set(state.plan.map((row) => row.testCase).filter(Boolean))]; }
function rowsForCase() { return state.plan.filter((row) => row.testCase === state.selectedCase).sort((a,b) => Number(a.stepNo) - Number(b.stepNo)); }

function render() {
  const rows = rowsForCase();
  $("planStatus").textContent = state.plan.length ? `${state.plan.length} steps loaded` : "No plan loaded";
  $("stepCounter").textContent = rows.length ? `${state.currentStep + 1} / ${rows.length}` : "0 / 0";
  $("eventCount").textContent = `${state.events.length} event${state.events.length === 1 ? "" : "s"}`;
  $("monitorButton").textContent = state.monitoring ? "Stop monitoring" : "Start monitoring";
  $("monitorButton").classList.toggle("active", state.monitoring);
  $("previousButton").disabled = !rows.length || state.currentStep === 0;
  $("completeButton").disabled = !rows.length;
  const current = rows[state.currentStep];
  $("stepView").className = current ? "step-view" : "step-view empty";
  $("stepView").innerHTML = current ? `<div class="step-label">${escapeHtml(current.system)} · Step ${escapeHtml(current.stepNo)}</div><div class="step-action">${escapeHtml(current.action || "Perform this step")}</div><div class="step-row"><strong>Target:</strong> ${escapeHtml(current.target || "—")}</div><div class="step-row"><strong>Input:</strong> ${escapeHtml(current.input || "—")}</div><div class="step-row"><strong>Expected:</strong> ${escapeHtml(current.expectedResult || "—")}</div>` : "Import a plan and select a test case to begin.";
  $("eventList").innerHTML = state.events.slice(-20).reverse().map((event) => `<div class="event"><b>${escapeHtml(event.kind)}</b> · ${escapeHtml(event.target?.text || event.target?.selector || "unknown target")}</div>`).join("") || '<div class="event">No browser activity recorded yet.</div>';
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
  const parsed = parseDelimited(await file.text());
  state.plan = parsed; state.selectedCase = cases()[0] || ""; state.currentStep = 0;
  await chrome.storage.local.set({ qaState: state }); render(); populateCases();
});

function populateCases() {
  const select = $("caseSelect"); const values = cases(); select.disabled = !values.length;
  select.innerHTML = values.map((value) => `<option>${escapeHtml(value)}</option>`).join("") || "<option>No test cases</option>";
  if (state.selectedCase) select.value = state.selectedCase;
}

$("caseSelect").addEventListener("change", async (event) => { state.selectedCase = event.target.value; state.currentStep = 0; await chrome.storage.local.set({ qaState: state }); render(); });
$("monitorButton").addEventListener("click", async () => { state = await send("set-monitoring", { enabled: !state.monitoring }); render(); });
$("clearButton").addEventListener("click", async () => { state = await send("clear-events"); render(); });
$("previousButton").addEventListener("click", async () => { state = await send("set-step", { step: Math.max(0, state.currentStep - 1) }); render(); });
$("completeButton").addEventListener("click", async () => { const max = rowsForCase().length - 1; state = await send("set-step", { step: Math.min(max, state.currentStep + 1) }); render(); });

(async () => { state = await send("get-state"); populateCases(); render(); setInterval(async () => { state = await send("get-state"); render(); }, 1000); })();
