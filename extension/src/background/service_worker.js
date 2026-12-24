const DEFAULT_STATE = {
  plan: [],
  selectedCase: "",
  currentStep: 0,
  stepStartedAt: null,
  monitoring: false,
  testComplete: false,
  completionAt: null,
  events: [],
  startedAt: null
};

async function getState() {
  const saved = await chrome.storage.local.get("qaState");
  return { ...DEFAULT_STATE, ...(saved.qaState || {}) };
}

async function saveState(state) {
  await chrome.storage.local.set({ qaState: state });
  return state;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    const state = await getState();

    if (message.type === "record-event") {
      if (!state.monitoring) {
        sendResponse({ ok: true, ignored: true });
        return;
      }
      state.events = [...state.events, { ...message.event, tabId: sender.tab?.id, recordedAt: new Date().toISOString() }];
      await saveState(state);
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "get-state") {
      sendResponse(state);
      return;
    }

    if (message.type === "set-monitoring") {
      state.monitoring = message.enabled;
      if (message.enabled && !state.startedAt) state.startedAt = new Date().toISOString();
      if (message.enabled && !state.stepStartedAt) state.stepStartedAt = new Date().toISOString();
      await saveState(state);
      sendResponse(state);
      return;
    }

    if (message.type === "clear-events") {
      state.events = [];
      state.startedAt = null;
      state.stepStartedAt = null;
      state.currentStep = 0;
      state.monitoring = false;
      state.testComplete = false;
      state.completionAt = null;
      await saveState(state);
      sendResponse(state);
      return;
    }

    if (message.type === "set-step") {
      state.currentStep = message.step;
      state.stepStartedAt = new Date().toISOString();
      await saveState(state);
      sendResponse(state);
      return;
    }

    if (message.type === "complete-test") {
      state.monitoring = false;
      state.testComplete = true;
      state.completionAt = new Date().toISOString();
      await saveState(state);
      sendResponse(state);
    }
  })();
  return true;
});
