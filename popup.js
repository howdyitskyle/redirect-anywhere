function applyTheme() {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}
applyTheme();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

const masterToggle = document.getElementById("masterToggle");
const rulesList = document.getElementById("rulesList");
const emptyState = document.getElementById("emptyState");
const inputSource = document.getElementById("inputSource");
const inputTarget = document.getElementById("inputTarget");
const addBtn = document.getElementById("addBtn");
const errorMsg = document.getElementById("errorMsg");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const fileInput = document.getElementById("fileInput");
const mergeModal = document.getElementById("mergeModal");
const mergeStats = document.getElementById("mergeStats");
const mergeReplace = document.getElementById("mergeReplace");
const mergeSkip = document.getElementById("mergeSkip");
const mergeCancel = document.getElementById("mergeCancel");

function cleanDomain(input) {
  let s = input.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "");
  s = s.replace(/\/.*$/, "");
  s = s.replace(/^www\./, "");
  s = s.replace(/:+.*$/, "");
  return s;
}

function isValidDomain(s) {
  if (!s || s.length > 253) return false;
  const parts = s.split(".");
  if (parts.length < 2) return false;
  return parts.every(p => p.length > 0 && /^[a-z0-9-]+$/.test(p));
}

let errorTimeout;
function showError(msg) {
  clearTimeout(errorTimeout);
  errorMsg.style.color = "var(--danger)";
  errorMsg.textContent = msg;
  errorTimeout = setTimeout(() => { errorMsg.textContent = ""; }, 3000);
}

function showSuccess(msg) {
  clearTimeout(errorTimeout);
  errorMsg.style.color = "var(--target-color)";
  errorMsg.textContent = msg;
  errorTimeout = setTimeout(() => { errorMsg.textContent = ""; }, 3000);
}

function renderRules(rules) {
  rulesList.innerHTML = "";
  emptyState.style.display = rules.length === 0 ? "block" : "none";

  rules.forEach(rule => {
    const row = document.createElement("div");
    row.className = "rule-row";

    row.innerHTML = `
      <span class="rule-text">
        <span class="domain-source">${rule.source}</span>
        <span class="rule-arrow">&rarr;</span>
        <span class="domain-target">${rule.target}</span>
      </span>
      <div class="rule-actions">
        <label class="switch small">
          <input type="checkbox" class="rule-toggle" data-id="${rule.id}" ${rule.enabled ? "checked" : ""}>
          <span class="slider"></span>
        </label>
        <button class="delete-btn" data-id="${rule.id}" title="Delete">&times;</button>
      </div>
    `;
    rulesList.appendChild(row);
  });

  rulesList.querySelectorAll(".rule-toggle").forEach(el => {
    el.addEventListener("change", () => {
      chrome.runtime.sendMessage({ action: "toggleRule", id: Number(el.dataset.id) }, (resp) => {
        if (!resp) return;
        if (resp.error) { showError(resp.error); return; }
        if (resp.rules) renderRules(resp.rules);
      });
    });
  });

  rulesList.querySelectorAll(".delete-btn").forEach(el => {
    el.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "removeRule", id: Number(el.dataset.id) }, (resp) => {
        if (!resp) return;
        if (resp.error) { showError(resp.error); return; }
        if (resp.rules) renderRules(resp.rules);
      });
    });
  });
}

function loadState() {
  chrome.runtime.sendMessage({ action: "getRules" }, (resp) => {
    if (!resp) return;
    masterToggle.checked = resp.enabled;
    renderRules(resp.rules);
  });
}

masterToggle.addEventListener("change", () => {
  chrome.runtime.sendMessage({ action: "toggleAll", enabled: masterToggle.checked }, (resp) => {
    if (!resp) return;
    if (resp.error) { showError(resp.error); return; }
    if (resp.rules) renderRules(resp.rules);
  });
});

addBtn.addEventListener("click", () => {
  const source = cleanDomain(inputSource.value);
  const target = cleanDomain(inputTarget.value);

  if (!isValidDomain(source)) {
    showError("Invalid source domain");
    return;
  }
  if (!isValidDomain(target)) {
    showError("Invalid target domain");
    return;
  }
  if (source === target) {
    showError("Source and target must be different");
    return;
  }

  chrome.runtime.sendMessage({ action: "addRule", source, target }, (resp) => {
    if (!resp) return;
    if (resp.error) {
      showError(resp.error);
      return;
    }
    if (resp.rules) {
      renderRules(resp.rules);
      inputSource.value = "";
      inputTarget.value = "";
    }
  });
});

[inputSource, inputTarget].forEach(el => {
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addBtn.click();
  });
});

function exportRules() {
  chrome.runtime.sendMessage({ action: "getRules" }, (resp) => {
    if (!resp) return;
    const payload = {
      version: 1,
      rules: resp.rules.map(r => ({
        id: r.id,
        source: r.source,
        target: r.target,
        enabled: r.enabled
      }))
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `redirect-rules-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

let pendingImport = [];
let pendingNewCount = 0;

function validateImportedRules(rules) {
  if (!Array.isArray(rules)) return [];
  return rules
    .filter(r => r && typeof r.source === "string" && typeof r.target === "string")
    .map(r => ({
      source: cleanDomain(r.source),
      target: cleanDomain(r.target),
      enabled: r.enabled !== false
    }))
    .filter(r => isValidDomain(r.source) && isValidDomain(r.target) && r.source !== r.target);
}

function handleImportFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  fileInput.value = "";

  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try {
      data = JSON.parse(reader.result);
    } catch {
      showError("Invalid JSON file");
      return;
    }

    const raw = data.rules || data;
    const rawCount = Array.isArray(raw) ? raw.length : 0;
    const validated = validateImportedRules(raw);
    const skipped = rawCount - validated.length;

    if (validated.length === 0) {
      const msg = skipped > 0
        ? `${rawCount} row${rawCount !== 1 ? "s" : ""} read, all filtered out (invalid domains, self-referencing, etc.)`
        : "No valid rules found in file";
      showError(msg);
      return;
    }

    chrome.runtime.sendMessage({ action: "getRules" }, (resp) => {
      if (!resp) return;
      const existingSources = new Set(resp.rules.map(r => r.source));
      const uniqueImport = [];
      const seen = new Set();
      for (const r of validated) {
        if (!seen.has(r.source)) {
          seen.add(r.source);
          uniqueImport.push(r);
        }
      }
      const duplicates = uniqueImport.filter(r => existingSources.has(r.source)).length;
      const newCount = uniqueImport.length - duplicates;

      if (duplicates === 0) {
        doImport(uniqueImport, "skipDuplicates", () => {
          showSuccess(`Imported ${uniqueImport.length} rule${uniqueImport.length !== 1 ? "s" : ""}`);
        });
        return;
      }

      pendingImport = uniqueImport;
      pendingNewCount = newCount;
      let stats = `${uniqueImport.length} rule${uniqueImport.length !== 1 ? "s" : ""} found.`;
      if (skipped > 0) stats += ` ${skipped} row${skipped !== 1 ? "s" : ""} skipped (invalid).`;
      stats += ` ${duplicates} already exist, ${newCount} new.`;
      mergeStats.textContent = stats;
      mergeModal.style.display = "flex";
    });
  };
  reader.readAsText(file);
}

function doImport(rules, strategy, onSuccess) {
  chrome.runtime.sendMessage({ action: "importRules", rules, strategy }, (resp) => {
    if (!resp) return;
    if (resp.error) { showError(resp.error); return; }
    if (resp.rules) {
      renderRules(resp.rules);
      if (onSuccess) onSuccess(resp.rules);
    }
  });
}

function hideModal() {
  mergeModal.style.display = "none";
  pendingImport = [];
  pendingNewCount = 0;
}

exportBtn.addEventListener("click", exportRules);
importBtn.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", handleImportFile);
mergeReplace.addEventListener("click", () => {
  const n = pendingImport.length;
  doImport(pendingImport, "replace", () => {
    showSuccess(`Import replaced all rules (${n} rule${n !== 1 ? "s" : ""})`);
  });
  hideModal();
});
mergeSkip.addEventListener("click", () => {
  const n = pendingNewCount;
  doImport(pendingImport, "skipDuplicates", () => {
    if (n > 0) showSuccess(`Imported ${n} new rule${n !== 1 ? "s" : ""}`);
  });
  hideModal();
});
mergeCancel.addEventListener("click", hideModal);

loadState();
