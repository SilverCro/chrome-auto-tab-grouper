import { determineGroup } from '../utils/url-matcher.js';

// Initialize storage on install with new structure
chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.sync.get(['defaultPathDepth', 'domainConfigs', 'autoGroupEnabled'], (result) => {
        const updates = {};
        if (result.autoGroupEnabled === undefined) updates.autoGroupEnabled = true;
        if (result.onlyGroupConfiguredDomains === undefined) updates.onlyGroupConfiguredDomains = true; // Default: Whitelist mode
        if (result.defaultPathDepth === undefined) updates.defaultPathDepth = 0; // Default: Domain only
        if (result.domainConfigs === undefined) updates.domainConfigs = {}; // Map: domain -> depth
        
        if (Object.keys(updates).length > 0) {
            chrome.storage.sync.set(updates);
        }
    });
});

// Listen for tab updates
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url) {
        await handleTabUpdate(tab);
    }
});

// Listen for tab creation
chrome.tabs.onCreated.addListener(async (tab) => {
    if (tab.url && tab.url !== 'chrome://newtab/') {
        await handleTabUpdate(tab);
    }
});

// Listen for manual regroup requests from Popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'regroup_all') {
        regroupAllTabs().then(() => {
            sendResponse({ status: 'done' });
        });
        return true; // Keep channel open for async response
    } else if (request.action === 'focus_group') {
        focusGroup(request.groupId, request.windowId);
    } else if (request.action === 'ungroup_all') {
        ungroupAllTabs().then(() => {
            sendResponse({ status: 'done' });
        });
        return true;
    }
});

async function ungroupAllTabs() {
    try {
        const tabs = await chrome.tabs.query({});
        const tabsToUngroup = tabs.filter(t => t.groupId !== -1).map(t => t.id);
        if (tabsToUngroup.length > 0) {
            await chrome.tabs.ungroup(tabsToUngroup);
        }
    } catch (e) {
        console.error("Ungroup failed", e);
    }
}

async function focusGroup(groupId, windowId) {
    try {
        await chrome.windows.update(windowId, { focused: true });
        const tabs = await chrome.tabs.query({ groupId: groupId });
        if (tabs.length > 0) {
            await chrome.tabs.update(tabs[0].id, { active: true });
        }
    } catch (e) {
        console.error("Focus group failed", e);
    }
}

async function handleTabUpdate(tab) {
    const data = await chrome.storage.sync.get(['defaultPathDepth', 'domainConfigs', 'autoGroupEnabled', 'onlyGroupConfiguredDomains', 'mergeAcrossWindows']);
    await applyGrouping(tab, data);
}

async function regroupAllTabs() {
    const data = await chrome.storage.sync.get(['defaultPathDepth', 'domainConfigs', 'autoGroupEnabled', 'onlyGroupConfiguredDomains', 'mergeAcrossWindows']);
    
    if (data.autoGroupEnabled === false) return;

    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
        // Skip pinned tabs or special chrome:// pages if desired, but currently we just group valid URLs
        if (tab.url && !tab.url.startsWith('chrome://')) {
            await applyGrouping(tab, data);
        }
    }
}

async function applyGrouping(tab, data) {
    // Refresh tab object to ensure we have the latest windowId/groupId
    // This is critical during batch regrouping where tabs might have moved
    try {
        tab = await chrome.tabs.get(tab.id);
    } catch (e) {
        // Tab might have been closed
        return;
    }

    if (data.autoGroupEnabled === false) return;

    const domainConfigs = data.domainConfigs || {};
    let hostname;
    try {
        hostname = new URL(tab.url).hostname;
    } catch (e) {
        if (tab.groupId !== -1) {
             await chrome.tabs.ungroup(tab.id);
        }
        return;
    }

    // Check whitelist mode
    let shouldUngroup = false;
    if (data.onlyGroupConfiguredDomains === true) {
        if (!domainConfigs.hasOwnProperty(hostname)) {
            shouldUngroup = true;
        }
    }

    let groupName = null;
    if (!shouldUngroup) {
        groupName = determineGroup(tab.url, {
            defaultPathDepth: data.defaultPathDepth,
            domainConfigs: domainConfigs
        });

        if (!groupName) {
            shouldUngroup = true;
        }
    }

    if (shouldUngroup) {
        if (tab.groupId !== -1) {
            await chrome.tabs.ungroup(tab.id);
        }
    } else {
        await groupTab(tab, groupName, data.mergeAcrossWindows);
    }
}

async function groupTab(tab, groupName, mergeAcrossWindows) {
    // 1. Check current window first
    if (tab.groupId !== -1) {
        try {
            const currentGroup = await chrome.tabGroups.get(tab.groupId);
            if (currentGroup.title === groupName) {
                // Already in the correct group
                if (!mergeAcrossWindows) {
                    return;
                }
                
                // If merging is enabled, check if there are other groups with the same name in other windows
                // and pull them here.
                const allGroups = await chrome.tabGroups.query({ title: groupName });
                if (allGroups.length <= 1) {
                    return; 
                }

                // Merge other groups into the current one
                const otherGroups = allGroups.filter(g => g.id !== currentGroup.id);
                for (const remoteGroup of otherGroups) {
                    const remoteTabs = await chrome.tabs.query({ groupId: remoteGroup.id });
                    const remoteTabIds = remoteTabs.map(t => t.id);
                    if (remoteTabIds.length > 0) {
                        await chrome.tabs.move(remoteTabIds, { windowId: tab.windowId, index: -1 });
                        await chrome.tabs.group({ tabIds: remoteTabIds, groupId: currentGroup.id });
                    }
                }
                return;
            }
        } catch (e) {
            // Group might be gone
        }
    }

    // 2. Find matching groups
    // If mergeAcrossWindows is true, we search globally.
    // If false, we only search current window.
    const query = { title: groupName };
    if (!mergeAcrossWindows) {
        query.windowId = tab.windowId;
    }

    const groups = await chrome.tabGroups.query(query);
    let targetGroup = null;
    
    if (groups.length > 0) {
        // Preference 1: Group in current window
        targetGroup = groups.find(g => g.windowId === tab.windowId);
        
        if (targetGroup) {
            // Simply join the local group
            await chrome.tabs.group({ tabIds: tab.id, groupId: targetGroup.id });
            return;
        }
        
        // Preference 2: Group in other window (if enabled)
        // STRATEGY CHANGE: Pull remote tabs to CURRENT window
        if (mergeAcrossWindows) {
            const remoteGroup = groups[0]; // Take first remote group found
            
            // Get all tabs from the remote group
            const remoteTabs = await chrome.tabs.query({ groupId: remoteGroup.id });
            const remoteTabIds = remoteTabs.map(t => t.id);
            
            if (remoteTabIds.length > 0) {
                // Move remote tabs to current window
                // Note: Moving tabs changes their windowId and ungroups them automatically (usually)
                await chrome.tabs.move(remoteTabIds, { windowId: tab.windowId, index: -1 });
                
                // Group current tab AND moved tabs together
                const allTabIds = [tab.id, ...remoteTabIds];
                const newGroupId = await chrome.tabs.group({ tabIds: allTabIds });
                
                // Restore group styling
                await chrome.tabGroups.update(newGroupId, {
                    title: groupName,
                    color: remoteGroup.color
                });
                return;
            }
        }
    }
    
    // 3. Create new group (in current window)
    // If we are here, it means no suitable existing group was found (or remote pull failed).
    const groupId = await chrome.tabs.group({ tabIds: tab.id });
    const color = getColorForString(groupName);
    await chrome.tabGroups.update(groupId, { 
        title: groupName,
        color: color
    });
}

function getColorForString(str) {
    const colors = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan"];
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}
