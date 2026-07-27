const DEFAULT_RULES = [
  { source: "x.com", target: "xcancel.com" },
  { source: "twitter.com", target: "xcancel.com" }
];

const ICON_PREFIX = "icons/icon_";
const ICON_SIZES = [16, 48, 128];

function updateIcon(enabled) {
  const suffix = enabled ? "enabled" : "disabled";
  const path = {};
  ICON_SIZES.forEach(size => {
    path[size] = `${ICON_PREFIX}${suffix}_${size}.png`;
  });
  chrome.action.setIcon({ path });
}

function makeDnrRule(id, source, target) {
  return {
    id,
    priority: 1,
    action: {
      type: "redirect",
      redirect: { transform: { host: target, scheme: "https" } }
    },
    condition: {
      requestDomains: [source],
      resourceTypes: ["main_frame"]
    }
  };
}

async function getStorage() {
  const data = await chrome.storage.local.get({ enabled: true, rules: [], nextRuleId: 1 });
  return {
    enabled: data.enabled,
    rules: data.rules,
    nextRuleId: data.nextRuleId
  };
}

async function setStorage(data) {
  await chrome.storage.local.set(data);
}

async function syncDnrRules() {
  const { enabled, rules } = await getStorage();
  const activeRules = rules.filter(r => r.enabled);
  const dnrRules = activeRules.map(r => makeDnrRule(r.id, r.source, r.target));
  const allIds = rules.map(r => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: allIds,
    addRules: enabled ? dnrRules : []
  });

  updateIcon(enabled);
}

async function addRule(source, target) {
  const state = await getStorage();
  if (state.rules.some(r => r.source === source)) {
    throw new Error("Source domain already exists");
  }
  const id = state.nextRuleId;
  state.rules.push({ id, source, target, enabled: true });
  state.nextRuleId = id + 1;
  await setStorage(state);
  await syncDnrRules();
  return state.rules;
}

async function removeRule(id) {
  const state = await getStorage();
  state.rules = state.rules.filter(r => r.id !== id);
  await setStorage(state);
  await syncDnrRules();
  return state.rules;
}

async function toggleRule(id) {
  const state = await getStorage();
  const rule = state.rules.find(r => r.id === id);
  if (rule) rule.enabled = !rule.enabled;
  await setStorage(state);
  await syncDnrRules();
  return state.rules;
}

async function toggleAll(enabled) {
  const state = await getStorage();
  state.enabled = enabled;
  await setStorage(state);
  await syncDnrRules();
  return state.rules;
}

async function importRules(imported, strategy) {
  const state = await getStorage();

  if (strategy === "replace") {
    state.rules = imported.map((r, i) => ({
      id: i + 1,
      source: r.source,
      target: r.target,
      enabled: r.enabled !== false
    }));
    state.nextRuleId = state.rules.length + 1;
  } else {
    const existingSources = new Set(state.rules.map(r => r.source));
    let id = state.nextRuleId;
    for (const r of imported) {
      if (!existingSources.has(r.source)) {
        state.rules.push({
          id,
          source: r.source,
          target: r.target,
          enabled: r.enabled !== false
        });
        id++;
      }
    }
    state.nextRuleId = id;
  }

  await setStorage(state);
  await syncDnrRules();
  return state.rules;
}

function getRedirectTarget(url, rules) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    for (const rule of rules) {
      if (rule.enabled && (parsed.hostname === rule.source || parsed.hostname.endsWith("." + rule.source))) {
        parsed.hostname = rule.target;
        parsed.protocol = "https:";
        return parsed.href;
      }
    }
  } catch {}
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg.action) {
        case "getRules": {
          const state = await getStorage();
          sendResponse({ enabled: state.enabled, rules: state.rules });
          break;
        }
        case "addRule": {
          const rules = await addRule(msg.source, msg.target);
          sendResponse({ ok: true, rules });
          break;
        }
        case "removeRule": {
          const rules = await removeRule(msg.id);
          sendResponse({ ok: true, rules });
          break;
        }
        case "toggleRule": {
          const rules = await toggleRule(msg.id);
          sendResponse({ ok: true, rules });
          break;
        }
        case "toggleAll": {
          const rules = await toggleAll(msg.enabled);
          sendResponse({ ok: true, rules });
          break;
        }
        case "importRules": {
          const result = await importRules(msg.rules, msg.strategy);
          sendResponse({ ok: true, rules: result });
          break;
        }
        default:
          sendResponse({ error: "unknown action" });
      }
    } catch (e) {
      sendResponse({ error: e.message });
    }
  })();
  return true;
});

chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0) return;

  const { enabled, rules } = await getStorage();
  if (!enabled) return;

  const redirectUrl = getRedirectTarget(details.url, rules);
  if (redirectUrl) {
    chrome.tabs.update(details.tabId, { url: redirectUrl });
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const state = await getStorage();
    if (state.rules.length === 0) {
      state.rules = DEFAULT_RULES.map((r, i) => ({
        id: i + 1,
        source: r.source,
        target: r.target,
        enabled: true
      }));
      state.nextRuleId = DEFAULT_RULES.length + 1;
      state.enabled = true;
      await setStorage(state);
    }
    await syncDnrRules();
    updateIcon(state.enabled);
  } catch (e) {
    console.error("onInstalled error:", e);
  }
});
