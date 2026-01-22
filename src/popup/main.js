import { translations } from '../utils/i18n.js';

let currentLang = 'en';

document.addEventListener('DOMContentLoaded', async () => {
  detectContext();
  await setupLanguage();
  setupHeaderControls();
  setupSearch();
  setupGlobalSettings();
  setupDomainOverrides();
  loadGroups();
});

// --- Context Detection ---
function detectContext() {
  // Simple check: if we are in a popup, chrome.extension.getViews({type: 'popup'}) includes this window
  // If we are in side panel, type is 'tab' or 'sidebar' depending on browser version, but definitely not 'popup' usually?
  // Actually, getViews({type: 'popup'}) works reliably for the action popup.
  const popups = chrome.extension.getViews({ type: 'popup' });
  const isPopup = popups.includes(window);

  if (!isPopup) {
    document.body.classList.add('side-panel-mode');
  } else {
    // Show Side Panel button only in Popup mode
    const spBtn = document.getElementById('open-sidepanel-btn');
    if (spBtn) spBtn.style.display = 'inline-block';
  }
}

// --- I18n & Language ---

async function setupLanguage() {
    const data = await chrome.storage.sync.get(['language']);
    // Default to 'zh' if browser language is zh, otherwise 'en'
    const browserLang = navigator.language.startsWith('zh') ? 'zh' : 'en';
    currentLang = data.language || browserLang;

    const langSelect = document.getElementById('lang-select');
    if (langSelect) {
        langSelect.value = currentLang;
        langSelect.addEventListener('change', (e) => {
            currentLang = e.target.value;
            chrome.storage.sync.set({ language: currentLang });
            applyLanguage();
            // Reload dynamic lists to apply translation
            loadGroups();
            renderOverrides();
            
            // Update button state to reflect new language in tooltip
            chrome.storage.sync.get(['autoGroupEnabled'], (r) => {
                updateUngroupButtonState(r.autoGroupEnabled !== false);
            });
        });
    }
    
    applyLanguage();
}

function applyLanguage() {
    const t = translations[currentLang];
    
    // Update text content
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (t[key]) el.textContent = t[key];
    });

    // Update placeholders
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (t[key]) el.placeholder = t[key];
    });
}

function getTrans(key) {
    return translations[currentLang][key] || key;
}

// --- Actions ---

function triggerRegroup() {
  chrome.runtime.sendMessage({ action: 'regroup_all' }, (response) => {
    showStatus(getTrans('groupingUpdated'), false);
    setTimeout(loadGroups, 500); 
  });
}

function setupHeaderControls() {
  const btn = document.getElementById('refresh-groups-btn');
  btn.addEventListener('click', () => {
    triggerRegroup();
  });

  const ungroupBtn = document.getElementById('ungroup-all-btn');
  if (ungroupBtn) {
    ungroupBtn.addEventListener('click', () => {
        if (ungroupBtn.classList.contains('is-disabled')) return;
        
        chrome.runtime.sendMessage({ action: 'ungroup_all' }, (response) => {
            showStatus(getTrans('ungroupingMsg'), false);
            setTimeout(loadGroups, 500);
        });
    });
  }

  const spBtn = document.getElementById('open-sidepanel-btn');
  if (spBtn) {
    spBtn.addEventListener('click', async () => {
        const windowObj = await chrome.windows.getCurrent();
        // Requires user gesture, which click provides
        chrome.sidePanel.open({ windowId: windowObj.id });
        window.close(); // Close the popup
    });
  }
}

// --- Search & Groups Display ---

async function loadGroups() {
  const groups = await chrome.tabGroups.query({});
  renderGroups(groups);
}

function renderGroups(groups) {
  const list = document.getElementById('group-list');
  list.innerHTML = '';

  if (groups.length === 0) {
    const li = document.createElement('li');
    li.textContent = getTrans('noGroups');
    li.style.padding = '8px';
    li.style.color = '#888';
    list.appendChild(li);
    return;
  }

  groups.forEach(group => {
    const li = document.createElement('li');
    li.className = 'group-item';
    
    const colorDot = document.createElement('span');
    colorDot.className = 'group-color';
    colorDot.style.backgroundColor = group.color;
    
    const text = document.createElement('span');
    text.textContent = group.title || getTrans('untitledGroup');

    li.appendChild(colorDot);
    li.appendChild(text);

    li.addEventListener('click', () => {
      chrome.runtime.sendMessage({ 
        action: 'focus_group', 
        groupId: group.id, 
        windowId: group.windowId 
      });
    });

    list.appendChild(li);
  });
}

function setupSearch() {
  const input = document.getElementById('group-search');
  input.addEventListener('input', async (e) => {
    const query = e.target.value.toLowerCase();
    const groups = await chrome.tabGroups.query({});
    const filtered = groups.filter(g => (g.title || '').toLowerCase().includes(query));
    renderGroups(filtered);
  });
}

// --- Settings & Rules ---

function setupGlobalSettings() {
  const toggle = document.getElementById('auto-group-toggle');
  const whitelistToggle = document.getElementById('whitelist-mode-toggle');
  const crossWindowToggle = document.getElementById('cross-window-toggle');
  const depthSelect = document.getElementById('global-depth');
  
  chrome.storage.sync.get(['autoGroupEnabled', 'onlyGroupConfiguredDomains', 'mergeAcrossWindows', 'defaultPathDepth'], (result) => {
    const autoGroupEnabled = result.autoGroupEnabled !== false;
    toggle.checked = autoGroupEnabled;
    whitelistToggle.checked = result.onlyGroupConfiguredDomains !== false;
    crossWindowToggle.checked = result.mergeAcrossWindows === true; // Default false
    depthSelect.value = result.defaultPathDepth || 0;
    
    depthSelect.disabled = whitelistToggle.checked;
    updateUngroupButtonState(autoGroupEnabled);
  });

  toggle.addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.storage.sync.set({ autoGroupEnabled: enabled }, () => {
      showStatus(getTrans('settingsSaved'));
      updateUngroupButtonState(enabled);
      if (enabled) triggerRegroup();
    });
  });

  whitelistToggle.addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    chrome.storage.sync.set({ onlyGroupConfiguredDomains: isChecked }, () => {
      depthSelect.disabled = isChecked;
      showStatus(getTrans('modeUpdated'));
      triggerRegroup();
    });
  });

  crossWindowToggle.addEventListener('change', (e) => {
    chrome.storage.sync.set({ mergeAcrossWindows: e.target.checked }, () => {
      showStatus(getTrans('settingsSaved'));
      triggerRegroup();
    });
  });

  depthSelect.addEventListener('change', (e) => {
    chrome.storage.sync.set({ defaultPathDepth: parseInt(e.target.value, 10) }, () => {
      showStatus(getTrans('depthUpdated'));
      triggerRegroup();
    });
  });
}

function updateUngroupButtonState(isAutoGroupEnabled) {
  const btn = document.getElementById('ungroup-all-btn');
  const hint = document.getElementById('ungroup-hint');
  if (!btn) return;

  if (isAutoGroupEnabled) {
    btn.classList.add('is-disabled');
    btn.removeAttribute('title'); // Remove tooltip as we have explicit text now
    if (hint) hint.style.display = 'block';
  } else {
    btn.classList.remove('is-disabled');
    btn.title = getTrans('ungroupAllBtn');
    if (hint) hint.style.display = 'none';
  }
}

function setupDomainOverrides() {
  const btn = document.getElementById('add-override-btn');
  const fillBtn = document.getElementById('fill-current-btn');
  
  renderOverrides();

  // Fill current domain button
  if (fillBtn) {
    fillBtn.addEventListener('click', async () => {
        try {
            // Need to get the active tab of the current window (or last focused window if side panel)
            // For side panel, currentWindow might be the side panel itself or undefined behavior depending on chrome version
            // Safer to use { active: true, lastFocusedWindow: true } for side panel scenarios
            const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            if (tabs.length > 0 && tabs[0].url && tabs[0].url.startsWith('http')) {
                const url = new URL(tabs[0].url);
                const input = document.getElementById('domain-input');
                input.value = url.hostname;
                // Optional: Flash input to indicate success
                input.style.backgroundColor = '#f0fdf4';
                setTimeout(() => input.style.backgroundColor = '', 300);
            } else {
                showStatus(getTrans('invalidDomain'), true);
            }
        } catch (e) {
            console.error(e);
        }
    });
  }

  // Add new override
  btn.addEventListener('click', async () => {
    const domainInput = document.getElementById('domain-input');
    const depthSelect = document.getElementById('domain-depth');
    
    let domain = domainInput.value.trim().toLowerCase();
    try {
        if (domain.includes('://')) {
            domain = new URL(domain).hostname;
        } else if (domain.includes('/')) {
            domain = domain.split('/')[0];
        }
    } catch(e) {}

    const depth = parseInt(depthSelect.value, 10);

    if (!domain) {
      showStatus(getTrans('invalidDomain'), true);
      return;
    }

    const data = await chrome.storage.sync.get(['domainConfigs']);
    const configs = data.domainConfigs || {};
    configs[domain] = depth;
    
    chrome.storage.sync.set({ domainConfigs: configs }, () => {
      domainInput.value = '';
      renderOverrides();
      showStatus(getTrans('overrideSaved'));
      triggerRegroup();
    });
  });
}

async function renderOverrides() {
    const list = document.getElementById('override-list');
    list.innerHTML = '';
    
    const data = await chrome.storage.sync.get(['domainConfigs']);
    const configs = data.domainConfigs || {};
    
    if (Object.keys(configs).length === 0) {
        list.innerHTML = `<li style="padding:8px; color:#888; font-size:0.9em; text-align:center;">${getTrans('noOverrides')}</li>`;
        return;
    }

    Object.entries(configs).forEach(([domain, depth]) => {
        const li = document.createElement('li');
        li.className = 'override-item';
        
        const info = document.createElement('span');
        info.className = 'override-info';
        info.innerHTML = `<strong>${domain}</strong>: ${getTrans('depth' + depth) || 'Depth ' + depth}`;
        
        const delBtn = document.createElement('button');
        delBtn.textContent = getTrans('removeBtn');
        delBtn.className = 'delete-btn';
        delBtn.onclick = async () => {
            const currentData = await chrome.storage.sync.get(['domainConfigs']);
            const newConfigs = currentData.domainConfigs || {};
            delete newConfigs[domain];
            chrome.storage.sync.set({ domainConfigs: newConfigs }, () => {
              renderOverrides();
              triggerRegroup();
            });
        };

        li.appendChild(info);
        li.appendChild(delBtn);
        list.appendChild(li);
    });
}

function showStatus(msg, isError = false) {
  const el = document.getElementById('status-msg');
  el.textContent = msg;
  el.style.color = isError ? 'var(--danger-color)' : 'var(--success-color)';
  setTimeout(() => {
    el.textContent = '';
  }, 2000);
}
