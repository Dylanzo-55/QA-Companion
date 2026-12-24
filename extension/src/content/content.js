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

const describe = (element) => ({
  tag: element?.tagName?.toLowerCase() || "",
  type: element?.getAttribute?.("type") || "",
  text: (element?.innerText || element?.value || element?.getAttribute?.("aria-label") || "").trim().slice(0, 160),
  selector: selectorFor(element)
});

document.addEventListener("click", (event) => {
  chrome.runtime.sendMessage({
    type: "record-event",
    event: { kind: "click", target: describe(event.target), url: location.href }
  });
}, true);

document.addEventListener("input", (event) => {
  const element = event.target;
  const sensitive = element.type === "password" || element.autocomplete === "cc-number";
  chrome.runtime.sendMessage({
    type: "record-event",
    event: {
      kind: "input",
      target: describe(element),
      value: sensitive ? "[masked]" : String(element.value || "").slice(0, 500),
      url: location.href
    }
  });
}, true);
