const selectorFor = (element) => {
  if (!element || element.nodeType !== 1) return "";
  if (element.id) return `#${CSS.escape(element.id)}`;
  const name = element.getAttribute("name");
  if (name) return `${element.tagName.toLowerCase()}[name="${CSS.escape(name)}"]`;
  const parts = [];
  let current = element;
  while (current && current.nodeType === 1 && parts.length < 4) {
    let part = current.tagName.toLowerCase();
    const classes = [...current.classList].slice(0, 2);
    if (classes.length) part += `.${classes.map(CSS.escape).join(".")}`;
    parts.unshift(part);
    current = current.parentElement;
  }
  return parts.join(" > ");
};

function meaningfulText(element) {
  let current = element;
  for (let depth = 0; current && depth < 6; depth += 1, current = current.parentElement) {
    const values = [
      current.getAttribute?.("aria-label"),
      current.getAttribute?.("title"),
      current.getAttribute?.("data-automation-id"),
      current.getAttribute?.("data-testid"),
      current.innerText,
      current.value
    ].filter(Boolean).map((value) => String(value).trim()).filter(Boolean);
    if (values.length) return values[0].slice(0, 160);
  }
  return "";
}

const describe = (element) => ({
  tag: element?.tagName?.toLowerCase() || "",
  type: element?.getAttribute?.("type") || "",
  text: meaningfulText(element),
  selector: selectorFor(element)
});

function recordEvent(event) {
  try {
    // A tab can keep an older content script alive briefly after the extension
    // is reloaded. Ignore that stale event instead of throwing in the webpage.
    if (!chrome.runtime?.id) return;
    const pending = chrome.runtime.sendMessage({ type: "record-event", event });
    pending?.catch?.(() => {});
  } catch (_) {
    // The extension context was invalidated; the next page reload will install
    // a fresh content script.
  }
}

document.addEventListener("click", (event) => {
  recordEvent({ kind: "click", target: describe(event.target), url: location.href });
}, true);

// Word for the web can handle a toolbar command before a normal click reaches
// the document. Pointer-up still identifies the labelled toolbar button.
document.addEventListener("pointerup", (event) => {
  recordEvent({ kind: "click", target: describe(event.target), url: location.href });
}, true);

document.addEventListener("input", (event) => {
  const element = event.target;
  const sensitive = element.type === "password" || element.autocomplete === "cc-number";
  recordEvent({
    kind: "input",
    target: describe(element),
    value: sensitive ? "[masked]" : String(element.value ?? element.innerText ?? "").slice(0, 500),
    url: location.href
  });
}, true);

document.addEventListener("selectionchange", () => {
  const selectedText = String(window.getSelection?.()?.toString() || "").trim();
  if (!selectedText) return;
  recordEvent({ kind: "selection", selectedText: selectedText.slice(0, 500), url: location.href });
}, true);
